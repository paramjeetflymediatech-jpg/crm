#!/usr/bin/env node
/**
 * Self-Hosted VoIP HTTP <-> FreeSWITCH ESL / Asterisk AMI Bridge
 * Zero external dependencies — uses built-in Node http/net/fs modules.
 *
 * Environment Variables:
 *   VOIP_BRIDGE_PORT=4050
 *   VOIP_API_KEY=your-shared-api-key
 *   VOIP_ENGINE=freeswitch            (freeswitch | asterisk)
 *   FS_HOST=127.0.0.1
 *   FS_PORT=8021
 *   FS_PASSWORD=ClueCon
 *   FS_TRUNK_GATEWAY=my_sip_trunk     (Sofia gateway name in FreeSWITCH)
 *   AMI_HOST=127.0.0.1
 *   AMI_PORT=5038
 *   AMI_USER=crm_ami
 *   AMI_SECRET=supersecret
 *   RECORDINGS_DIR=/var/lib/voip-recordings
 */

const http = require('http');
const net = require('net');
const fs = require('fs');
const path = require('path');

const PORT = parseInt(process.env.VOIP_BRIDGE_PORT || '4050', 10);
const API_KEY = process.env.VOIP_API_KEY || '';
const ENGINE = (process.env.VOIP_ENGINE || 'freeswitch').toLowerCase();
const RECORDINGS_DIR = process.env.RECORDINGS_DIR || '/var/lib/voip-recordings';

fs.mkdirSync(RECORDINGS_DIR, { recursive: true });

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1024 * 1024) {
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(payload));
}

function buildDialEndpoint(number, trunkGateway) {
  const clean = String(number || '').trim();
  if (/^sip:/i.test(clean)) return `sofia/external/${clean.replace(/^sip:/i, '')}`;
  // 2-6 digit internal SIP extension registered on FreeSWITCH
  if (/^\d{2,6}$/.test(clean)) return `user/${clean}`;
  return `sofia/gateway/${trunkGateway}/${clean}`;
}

/**
 * Send a raw FreeSWITCH ESL bgapi originate command via TCP (default port 8021)
 */
function originateFreeSwitch({ callSid, fromNumber, toNumber, didNumber, context, recordPath, webhookUrl = '', webhookSecret = '' }) {
  const host = process.env.FS_HOST || '127.0.0.1';
  const port = parseInt(process.env.FS_PORT || '8021', 10);
  const password = process.env.FS_PASSWORD || 'ClueCon';
  const trunk = process.env.FS_TRUNK_GATEWAY || 'my_sip_trunk';

  const legA = buildDialEndpoint(fromNumber, trunk);
  const destNumber = /^\d{2,6}$/.test(toNumber) ? toNumber : toNumber;
  const callerId = didNumber || fromNumber;

  const vars = [
    `origination_uuid=${callSid}`,
    `origination_caller_id_number=${callerId}`,
    `RECORD_STEREO=true`,
    `crm_record_file=${recordPath}`,
    ...(webhookUrl ? [`crm_webhook_url=${webhookUrl}`] : []),
    ...(webhookSecret ? [`crm_webhook_secret=${webhookSecret}`] : [])
  ].join(',');

  const command = `bgapi originate {${vars}}${legA} ${destNumber} XML ${context || 'crm-outbound'}\n\n`;

  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host, port });
    let buffer = '';
    let authed = false;
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        socket.destroy();
        reject(new Error('FreeSWITCH ESL connection timed out'));
      }
    }, 10000);

    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      if (!authed && buffer.includes('Content-Type: auth/request')) {
        authed = true;
        buffer = '';
        socket.write(`auth ${password}\n\n`);
      } else if (authed && buffer.includes('+OK accepted')) {
        buffer = '';
        socket.write(command);
      } else if (authed && buffer.includes('Reply-Text:')) {
        settled = true;
        clearTimeout(timer);
        const ok = buffer.includes('+OK');
        const replyLine = buffer.split('\n').find((l) => l.startsWith('Reply-Text:')) || '';
        socket.end();
        if (ok) {
          resolve({ accepted: true, reply: replyLine.trim() });
        } else {
          reject(new Error(replyLine.trim() || 'FreeSWITCH originate rejected'));
        }
      }
    });

    socket.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    });
  });
}

/**
 * Send an Asterisk AMI Originate action via TCP (default port 5038)
 */
function originateAsterisk({ callSid, fromNumber, toNumber, didNumber, context, recordPath }) {
  const host = process.env.AMI_HOST || '127.0.0.1';
  const port = parseInt(process.env.AMI_PORT || '5038', 10);
  const user = process.env.AMI_USER || 'crm_ami';
  const secret = process.env.AMI_SECRET || 'supersecret';
  const trunk = process.env.ASTERISK_TRUNK || 'my_sip_trunk';

  const channel = /^\d{2,6}$/.test(fromNumber)
    ? `PJSIP/${fromNumber}`
    : `PJSIP/${fromNumber}@${trunk}`;

  const loginBlock = `Action: Login\r\nUsername: ${user}\r\nSecret: ${secret}\r\n\r\n`;
  const originateBlock = [
    'Action: Originate',
    `ActionID: ${callSid}`,
    `Channel: ${channel}`,
    `Exten: ${toNumber}`,
    `Context: ${context || 'crm-outbound'}`,
    'Priority: 1',
    `CallerID: ${didNumber || fromNumber}`,
    `Variable: CRM_CALL_SID=${callSid}`,
    `Variable: CRM_RECORD_FILE=${recordPath}`,
    'Async: true',
    '',
    ''
  ].join('\r\n');

  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host, port });
    let buffer = '';
    let loggedIn = false;
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        socket.destroy();
        reject(new Error('Asterisk AMI connection timed out'));
      }
    }, 10000);

    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      if (!loggedIn && buffer.includes('Authentication accepted')) {
        loggedIn = true;
        buffer = '';
        socket.write(originateBlock);
      } else if (loggedIn && (buffer.includes('Originate successfully queued') || buffer.includes('Response: Error'))) {
        settled = true;
        clearTimeout(timer);
        const ok = buffer.includes('Originate successfully queued');
        socket.end();
        if (ok) resolve({ accepted: true });
        else reject(new Error('Asterisk AMI Originate rejected'));
      }
    });

    socket.on('connect', () => {
      socket.write(loginBlock);
    });

    socket.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    });
  });
}

/**
 * Push webhook status + optional stereo WAV file upload back to the CRM
 */
async function postRecordingToCrm({
  webhookUrl,
  webhookSecret,
  callSid,
  status,
  duration,
  direction = 'outbound',
  fromNumber,
  toNumber,
  didNumber,
  recordPath
}) {
  if (!webhookUrl) return;
  const form = new FormData();
  form.append('call_sid', callSid);
  form.append('status', status || 'completed');
  form.append('duration', String(duration || 0));
  form.append('direction', direction);
  if (fromNumber) form.append('from_number', fromNumber);
  if (toNumber) form.append('to_number', toNumber);
  if (didNumber) form.append('did_number', didNumber);

  if (recordPath && fs.existsSync(recordPath)) {
    const fileBuf = fs.readFileSync(recordPath);
    form.append('file', new Blob([fileBuf], { type: 'audio/wav' }), path.basename(recordPath));
  }

  await fetch(webhookUrl, {
    method: 'POST',
    headers: webhookSecret ? { 'x-voip-secret': webhookSecret } : {},
    body: form
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    return sendJson(res, 200, { ok: true, engine: ENGINE });
  }

  if (API_KEY) {
    const bearer = (req.headers['authorization'] || '').replace(/^Bearer\s+/i, '').trim();
    const headerKey = req.headers['x-voip-api-key'] || bearer;
    if (headerKey !== API_KEY) {
      return sendJson(res, 401, { error: 'Unauthorized bridge request' });
    }
  }

  if (req.method === 'POST' && req.url === '/originate') {
    try {
      const body = await readJsonBody(req);
      const callSid = String(body.call_sid || `call_${Date.now()}`);
      const fromNumber = String(body.from_number || '').trim();
      const toNumber = String(body.to_number || '').trim();
      const didNumber = String(body.did_number || '').trim();
      const context = String(body.context || 'crm-outbound').trim();

      if (!fromNumber || !toNumber) {
        return sendJson(res, 400, { error: 'from_number and to_number are required' });
      }

      const recordPath = path.join(RECORDINGS_DIR, `${callSid}.wav`);
      const params = {
        callSid,
        fromNumber,
        toNumber,
        didNumber,
        context,
        recordPath,
        webhookUrl: String(body.webhook_url || '').trim(),
        webhookSecret: String(body.webhook_secret || '').trim()
      };

      const engine = (body.provider || ENGINE).toLowerCase();
      if (engine === 'asterisk') {
        await originateAsterisk(params);
      } else {
        await originateFreeSwitch(params);
      }

      return sendJson(res, 200, {
        ok: true,
        call_sid: callSid,
        status: 'ringing',
        record_path: recordPath
      });
    } catch (err) {
      console.error('[VoIP Bridge] Originate error:', err.message);
      return sendJson(res, 502, { error: err.message });
    }
  }

  if (req.method === 'POST' && req.url === '/push-recording') {
    try {
      const body = await readJsonBody(req);
      await postRecordingToCrm(body);
      return sendJson(res, 200, { ok: true });
    } catch (err) {
      return sendJson(res, 500, { error: err.message });
    }
  }

  return sendJson(res, 404, { error: 'Not found' });
});

server.listen(PORT, () => {
  console.log(`[CRM VoIP Bridge] Listening on port ${PORT} using engine="${ENGINE}"`);
});
