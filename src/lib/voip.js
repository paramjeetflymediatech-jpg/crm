const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');

/**
 * Normalize a phone number or SIP extension for VoIP dialing.
 * Short numeric values (<= 6 digits) are preserved as internal SIP extensions.
 */
function normalizeDialNumber(raw, defaultCountryCode = '91') {
  const input = String(raw || '').trim();
  if (!input) return '';

  if (/^sip:/i.test(input)) return input;

  // Preserve internal SIP extensions such as "1001" or "204"
  if (/^\d{2,6}$/.test(input)) return input;

  const hasPlus = input.startsWith('+');
  const digits = input.replace(/[^0-9]/g, '');
  if (!digits) return '';

  if (hasPlus) return `+${digits}`;
  if (digits.length === 10 && defaultCountryCode) {
    return `+${defaultCountryCode.replace(/[^0-9]/g, '')}${digits}`;
  }
  return digits.startsWith('0') ? `+${defaultCountryCode.replace(/[^0-9]/g, '')}${digits.slice(1)}` : `+${digits}`;
}

function matchPhoneLast10(raw) {
  const digits = String(raw || '').replace(/[^0-9]/g, '');
  return digits.length >= 7 ? digits.slice(-10) : '';
}

function verifyWebhookSecret(provided, expected) {
  const a = String(provided || '').trim();
  const b = String(expected || '').trim();
  if (!a || !b) return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifyAnyWebhookSecret(provided, companySecret) {
  if (verifyWebhookSecret(provided, companySecret)) return true;
  const sharedSecret = String(process.env.VOIP_WEBHOOK_SECRET || '').trim();
  if (sharedSecret && verifyWebhookSecret(provided, sharedSecret)) return true;
  return false;
}

function normalizeCallStatus(rawStatus, hangupCause = '') {
  const s = `${rawStatus || ''} ${hangupCause || ''}`.trim().toLowerCase();
  if (!s) return 'initiated';
  if (/busy|user_busy/.test(s)) return 'busy';
  if (/no[_ -]?answer|no_user_response|originator_cancel|cancel|timeout|missed/.test(s)) return 'no-answer';
  if (/fail|reject|congestion|unallocated|error|invalid/.test(s)) return 'failed';
  if (/complete|hangup|normal_clearing|ended|finished|done/.test(s)) return 'completed';
  if (/answer|in[_ -]?progress|bridge|connected|active/.test(s)) return 'in-progress';
  if (/ring|early|progress/.test(s)) return 'ringing';
  if (/init|start|queued/.test(s)) return 'initiated';
  return 'completed';
}

async function triggerVoipOriginate({
  company,
  callSid,
  agentPhone,
  customerPhone,
  leadId = null,
  userId = null,
  webhookUrl
}) {
  const serverUrl = String(company.voip_server_url || '').trim().replace(/\/+$/, '');
  if (!serverUrl) {
    throw new Error('VoIP Server URL is not configured for this company.');
  }

  const endpoint = serverUrl.endsWith('/originate') ? serverUrl : `${serverUrl}/originate`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);

  try {
    const headers = {
      'Content-Type': 'application/json'
    };
    if (company.voip_api_key) {
      headers['Authorization'] = `Bearer ${company.voip_api_key}`;
      headers['x-voip-api-key'] = company.voip_api_key;
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        call_sid: callSid,
        provider: company.voip_provider || 'freeswitch',
        context: company.voip_dialplan_context || 'crm-outbound',
        did_number: company.voip_did_number || null,
        from_number: agentPhone,
        to_number: customerPhone,
        record_stereo: true,
        webhook_url: webhookUrl,
        webhook_secret: company.voip_webhook_secret || null,
        company_id: company.id,
        lead_id: leadId,
        user_id: userId
      })
    });

    const text = await res.text();
    let data = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { raw: text };
    }

    if (!res.ok) {
      throw new Error(data.error || data.message || `VoIP bridge returned HTTP ${res.status}`);
    }

    return {
      ok: true,
      callSid: data.call_sid || data.uuid || callSid,
      status: normalizeCallStatus(data.status || 'initiated'),
      raw: data
    };
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error('Timed out while contacting your VoIP server.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function resolveRecordingExt(filename = '', mimeType = '') {
  const ext = path.extname(String(filename || '')).toLowerCase();
  if (ext && /^\.[a-z0-9]{2,5}$/.test(ext)) return ext;
  const mt = String(mimeType || '').toLowerCase();
  if (mt.includes('wav')) return '.wav';
  if (mt.includes('ogg')) return '.ogg';
  if (mt.includes('mp4') || mt.includes('m4a')) return '.m4a';
  if (mt.includes('opus')) return '.opus';
  return '.mp3';
}

async function persistVoipRecording({ buffer = null, filename = '', mimeType = '', remoteUrl = '', apiKey = '' }) {
  const uploadDir = path.join(process.cwd(), 'public', 'uploads', 'call-recordings');
  await fs.mkdir(uploadDir, { recursive: true });

  let audioBuffer = buffer;
  let resolvedName = filename;
  let resolvedType = mimeType;

  if (!audioBuffer && remoteUrl) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const headers = {};
      if (apiKey) {
        headers['Authorization'] = `Bearer ${apiKey}`;
        headers['x-voip-api-key'] = apiKey;
      }
      const res = await fetch(remoteUrl, { headers, signal: controller.signal });
      if (!res.ok) {
        throw new Error(`Failed downloading VoIP recording (HTTP ${res.status})`);
      }
      resolvedType = res.headers.get('content-type') || resolvedType;
      if (!resolvedName) {
        try {
          resolvedName = path.basename(new URL(remoteUrl).pathname);
        } catch {
          resolvedName = 'voip-recording';
        }
      }
      audioBuffer = Buffer.from(await res.arrayBuffer());
    } finally {
      clearTimeout(timer);
    }
  }

  if (!audioBuffer || audioBuffer.length === 0) return null;

  const ext = resolveRecordingExt(resolvedName, resolvedType);
  const safeBase = String(resolvedName || 'voip')
    .replace(/\.[^/.]+$/, '')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 18) || 'voip';
  const outName = `voip-${Date.now()}-${crypto.randomBytes(3).toString('hex')}-${safeBase}${ext}`;

  await fs.writeFile(path.join(uploadDir, outName), audioBuffer);
  return `/uploads/call-recordings/${outName}`;
}

module.exports = {
  normalizeDialNumber,
  matchPhoneLast10,
  verifyWebhookSecret,
  verifyAnyWebhookSecret,
  normalizeCallStatus,
  triggerVoipOriginate,
  persistVoipRecording
};
