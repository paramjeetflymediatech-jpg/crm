const { NextResponse } = require('next/server');
const crypto = require('crypto');
const { Company, CallLog, Lead, LeadActivity } = require('@/models');
const { withApiAuth } = require('@/lib/apiGuard');
const { getIo } = require('@/socket/socketServer');
const { normalizeDialNumber, triggerVoipOriginate } = require('@/lib/voip');

async function postHandler(request) {
  try {
    const user = request.user;
    const companyId = request.companyId || user.company_id;
    const body = await request.json();

    const leadId = body.lead_id || body.leadId || null;
    const requestedPhone = body.phone_number || body.to_number || '';
    const rawAgentPhone = body.agent_phone || body.from_number || user.phone || '';

    let targetLead = null;
    if (leadId) {
      targetLead = await Lead.findByPk(leadId);
      if (!targetLead) {
        return NextResponse.json({ error: 'Lead not found.' }, { status: 404 });
      }
      if (user.role !== 'super_admin' && targetLead.company_id !== companyId) {
        return NextResponse.json({ error: 'Forbidden: Lead belongs to another workspace.' }, { status: 403 });
      }
    }

    const effectiveCompanyId = targetLead ? targetLead.company_id : companyId;
    if (!effectiveCompanyId) {
      return NextResponse.json({ error: 'Company context is required.' }, { status: 400 });
    }

    const company = await Company.findByPk(effectiveCompanyId);
    if (!company) {
      return NextResponse.json({ error: 'Company not found.' }, { status: 404 });
    }

    if (!company.voip_enabled) {
      return NextResponse.json({
        error: 'Cloud VoIP is not enabled for this workspace. Ask Super Admin to enable VoIP access.'
      }, { status: 403 });
    }

    if (!company.voip_server_url) {
      return NextResponse.json({
        error: 'VoIP Bridge Server URL is not configured yet. Configure it in Admin / Company Settings.'
      }, { status: 400 });
    }

    const countryCode = company.whatsapp_default_country_code || '91';
    const customerPhone = normalizeDialNumber(requestedPhone || targetLead?.phone || '', countryCode);
    const agentPhone = normalizeDialNumber(rawAgentPhone, countryCode);

    if (!customerPhone) {
      return NextResponse.json({ error: 'Customer phone number is required.' }, { status: 400 });
    }
    if (!agentPhone) {
      return NextResponse.json({
        error: 'Your Agent phone number or SIP extension is required (update your Profile phone or enter it in the dial popup).'
      }, { status: 400 });
    }

    const generatedCallSid = `crm_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;

    const callLog = await CallLog.create({
      company_id: company.id,
      lead_id: targetLead ? targetLead.id : null,
      user_id: user.id,
      call_sid: generatedCallSid,
      from_number: agentPhone,
      to_number: customerPhone,
      direction: 'outbound',
      duration: 0,
      status: 'initiated',
      provider: company.voip_provider || 'freeswitch',
      notes: `2-Legged VoIP Click-to-Call (${agentPhone} -> ${customerPhone})`
    });

    const protocol = request.headers.get('x-forwarded-proto') || 'https';
    const host = request.headers.get('host');
    const origin = process.env.NEXT_PUBLIC_APP_URL || (host ? `${protocol}://${host}` : '');
    const webhookUrl = origin ? `${origin.replace(/\/+$/, '')}/api/calls/voip/webhook` : '';

    try {
      const bridgeResult = await triggerVoipOriginate({
        company,
        callSid: generatedCallSid,
        agentPhone,
        customerPhone,
        leadId: targetLead ? targetLead.id : null,
        userId: user.id,
        webhookUrl
      });

      await callLog.update({
        call_sid: bridgeResult.callSid || generatedCallSid,
        status: bridgeResult.status || 'initiated'
      });

      if (targetLead) {
        await LeadActivity.create({
          lead_id: targetLead.id,
          user_id: user.id,
          action: 'VoIP Call Initiated',
          details: `Click-to-Call bridged via ${company.voip_provider || 'freeswitch'} (${agentPhone} -> ${customerPhone})`,
          timestamp: new Date()
        });
      }

      const io = getIo();
      if (io) {
        io.to(`company_${company.id}`).emit('call_updated', {
          callId: callLog.id,
          callSid: callLog.call_sid,
          status: callLog.status,
          leadId: callLog.lead_id
        });
      }

      return NextResponse.json({
        success: true,
        message: 'VoIP call initiated. Your phone/SIP extension will ring first.',
        call: callLog
      });
    } catch (bridgeErr) {
      await callLog.update({
        status: 'failed',
        notes: `${callLog.notes} • Bridge Error: ${bridgeErr.message}`
      });

      return NextResponse.json({
        error: bridgeErr.message || 'Failed to reach VoIP bridge server.',
        call: callLog
      }, { status: 502 });
    }
  } catch (error) {
    console.error('POST Click-to-Call Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export const POST = withApiAuth(postHandler);
