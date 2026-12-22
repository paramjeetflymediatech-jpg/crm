const { NextResponse } = require('next/server');
const { Op } = require('sequelize');
const { Company, CallLog, Lead, LeadActivity, Notification, User } = require('@/models');
const { getIo } = require('@/socket/socketServer');
const {
  matchPhoneLast10,
  verifyAnyWebhookSecret,
  normalizeCallStatus,
  persistVoipRecording
} = require('@/lib/voip');

async function parseWebhookPayload(request) {
  const contentType = String(request.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('multipart/form-data')) {
    const formData = await request.formData();
    const fields = {};
    let uploadedFile = null;
    for (const [k, v] of formData.entries()) {
      if (typeof v !== 'string' && v && typeof v.arrayBuffer === 'function') {
        uploadedFile = v;
      } else {
        fields[k] = v;
      }
    }
    return { fields, uploadedFile };
  }

  const json = await request.json().catch(() => ({}));
  return { fields: json || {}, uploadedFile: null };
}

export async function GET() {
  return NextResponse.json({
    status: 'ok',
    service: 'crm-voip-webhook'
  });
}

export async function POST(request) {
  try {
    const { fields, uploadedFile } = await parseWebhookPayload(request);

    const providedSecret =
      request.headers.get('x-voip-secret') ||
      request.nextUrl.searchParams.get('secret') ||
      fields.webhook_secret ||
      '';

    const callSid = String(fields.call_sid || fields.uuid || fields.Uniqueid || '').trim();
    const didNumber = String(fields.did_number || fields.did || '').trim();
    const direction = String(fields.direction || 'outbound').toLowerCase() === 'inbound' ? 'inbound' : 'outbound';
    const rawFrom = String(fields.from_number || fields.caller_id_number || fields.caller || '').trim();
    const rawTo = String(fields.to_number || fields.destination_number || fields.callee || '').trim();
    const duration = Math.max(0, parseInt(fields.duration || fields.billsec || '0', 10) || 0);
    const status = normalizeCallStatus(fields.status || fields.event, fields.hangup_cause || '');
    const remoteRecordingUrl = String(fields.recording_url || '').trim();

    // 1. Locate existing CallLog (if outbound Click-to-Call or follow-up event)
    let callLog = callSid ? await CallLog.findOne({ where: { call_sid: callSid } }) : null;

    // 2. Resolve Company
    let company = null;
    if (callLog) {
      company = await Company.findByPk(callLog.company_id);
    } else if (fields.company_id) {
      company = await Company.findByPk(fields.company_id);
    } else if (didNumber || rawTo) {
      const lookupDigits = matchPhoneLast10(didNumber || rawTo);
      if (lookupDigits) {
        company = await Company.findOne({
          where: {
            voip_enabled: true,
            voip_did_number: { [Op.like]: `%${lookupDigits}` }
          }
        });
      }
    }

    if (!company || !company.voip_enabled) {
      return NextResponse.json({ error: 'VoIP tenant not found or disabled.' }, { status: 404 });
    }

    // 3. Enforce per-company webhook secret OR shared server VOIP_WEBHOOK_SECRET
    if (!verifyAnyWebhookSecret(providedSecret, company.voip_webhook_secret)) {
      return NextResponse.json({ error: 'Unauthorized: Invalid VoIP webhook secret.' }, { status: 401 });
    }

    // 4. Persist stereo audio recording (direct upload or remote download from FreeSWITCH/Asterisk)
    let storedRecordingUrl = callLog?.recording_url || null;
    if (uploadedFile) {
      const buf = Buffer.from(await uploadedFile.arrayBuffer());
      const saved = await persistVoipRecording({
        buffer: buf,
        filename: uploadedFile.name || `${callSid || Date.now()}.wav`,
        mimeType: uploadedFile.type || 'audio/wav'
      });
      if (saved) storedRecordingUrl = saved;
    } else if (remoteRecordingUrl) {
      try {
        const saved = await persistVoipRecording({
          remoteUrl: remoteRecordingUrl,
          apiKey: company.voip_api_key || ''
        });
        if (saved) storedRecordingUrl = saved;
      } catch (dlErr) {
        console.warn('[VoIP Webhook] Failed downloading remote recording:', dlErr.message);
      }
    }

    // 5. Resolve Lead (for inbound or unmatched outbound calls)
    let leadId = callLog?.lead_id || (fields.lead_id ? parseInt(fields.lead_id, 10) : null);
    if (!leadId) {
      const customerRaw = direction === 'inbound' ? rawFrom : rawTo;
      const last10 = matchPhoneLast10(customerRaw);
      if (last10) {
        const matchedLead = await Lead.findOne({
          where: {
            company_id: company.id,
            phone: { [Op.like]: `%${last10}` }
          }
        });
        if (matchedLead) leadId = matchedLead.id;
      }
    }

    if (callLog) {
      await callLog.update({
        lead_id: callLog.lead_id || leadId,
        status,
        duration: duration > 0 ? duration : callLog.duration,
        recording_url: storedRecordingUrl,
        notes: fields.notes ? String(fields.notes) : callLog.notes
      });
    } else {
      callLog = await CallLog.create({
        company_id: company.id,
        lead_id: leadId,
        user_id: fields.user_id ? parseInt(fields.user_id, 10) : null,
        call_sid: callSid || `voip_${Date.now()}`,
        from_number: rawFrom || didNumber || 'Unknown',
        to_number: rawTo || didNumber || 'Unknown',
        direction,
        duration,
        status,
        recording_url: storedRecordingUrl,
        provider: company.voip_provider || 'freeswitch',
        notes: fields.notes || `VoIP ${direction} call${didNumber ? ` via ${didNumber}` : ''}`
      });
    }

    // 6. Write LeadActivity & Missed Call Notification on terminal states
    const isTerminal = ['completed', 'busy', 'no-answer', 'failed'].includes(status);
    if (leadId && isTerminal) {
      const durationLabel = duration > 0 ? ` (${Math.floor(duration / 60)}m ${duration % 60}s)` : '';
      const recLabel = storedRecordingUrl ? ' • Stereo recording saved' : '';
      await LeadActivity.create({
        lead_id: leadId,
        user_id: callLog.user_id || null,
        action: direction === 'inbound' ? 'Inbound VoIP Call' : 'VoIP Call Updated',
        details: `Status: ${status}${durationLabel}${recLabel}`,
        timestamp: new Date()
      });
    }

    if (direction === 'inbound' && ['no-answer', 'busy', 'failed'].includes(status)) {
      const admins = await User.findAll({
        where: { company_id: company.id, role: 'company_admin', status: 'active' }
      });
      for (const admin of admins) {
        await Notification.create({
          company_id: company.id,
          user_id: admin.id,
          lead_id: leadId,
          title: 'Missed Inbound VoIP Call',
          message: `Missed call from ${rawFrom || 'Unknown'} on ${didNumber || company.voip_did_number || 'VoIP DID'}`,
          type: 'Missed Call',
          is_read: false
        });
      }
    }

    const io = getIo();
    if (io) {
      io.to(`company_${company.id}`).emit('call_updated', {
        callId: callLog.id,
        callSid: callLog.call_sid,
        status: callLog.status,
        duration: callLog.duration,
        recording_url: callLog.recording_url,
        leadId: callLog.lead_id
      });
    }

    return NextResponse.json({
      success: true,
      callId: callLog.id,
      status: callLog.status,
      recordingSaved: Boolean(storedRecordingUrl)
    });
  } catch (error) {
    console.error('POST VoIP Webhook Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
