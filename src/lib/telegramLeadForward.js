const { Op } = require('sequelize');
const { Company, LeadActivity } = require('../models');

function escapeTelegramHtml(raw) {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function normalizeWhatsAppDigitsForLink(rawPhone, defaultCountryCode = '91') {
  if (!rawPhone) return null;
  let digits = String(rawPhone).replace(/[^0-9]/g, '');
  if (!digits) return null;
  if (digits.startsWith('00') && digits.length > 10) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  const cc = String(defaultCountryCode || '91').replace(/[^0-9]/g, '') || '91';
  if (digits.length === 10) digits = `${cc}${digits}`;
  return digits.length >= 10 && digits.length <= 15 ? digits : null;
}

function parseTelegramChatIds(rawChatIds) {
  if (!rawChatIds) return [];
  const tokens = String(rawChatIds)
    .split(/[\n,;]+/)
    .map(s => s.trim())
    .filter(Boolean);
  const unique = [];
  for (const t of tokens) {
    if (/^-?\d+$/.test(t) && !unique.includes(t)) {
      unique.push(t);
    }
  }
  return unique;
}

function buildTelegramLeadMessage({ lead, companyName, defaultCountryCode = '91', appUrl = '' }) {
  const leadName = `${lead.first_name || ''} ${lead.last_name || ''}`.trim() || 'New Lead';
  const waDigits = normalizeWhatsAppDigitsForLink(lead.phone, defaultCountryCode);
  const displayPhone = lead.phone ? (waDigits ? `+${waDigits}` : lead.phone) : 'Not provided';

  const lines = [
    `<b>🔔 New CRM Lead — ${escapeTelegramHtml(companyName || 'CRM')}</b>`,
    ``,
    `<b>Name:</b> ${escapeTelegramHtml(leadName)}`,
    `<b>Phone:</b> ${escapeTelegramHtml(displayPhone)}`,
    ...(lead.email ? [`<b>Email:</b> ${escapeTelegramHtml(lead.email)}`] : []),
    `<b>Source:</b> ${escapeTelegramHtml(lead.source || 'Direct')}`,
    ...(lead.subject ? [`<b>Subject:</b> ${escapeTelegramHtml(String(lead.subject).slice(0, 140))}`] : []),
    ...(lead.message ? [`<b>Message:</b> ${escapeTelegramHtml(String(lead.message).slice(0, 400))}`] : [])
  ];

  const buttons = [];
  if (waDigits) {
    const prefilledMsg = encodeURIComponent(`Hi ${leadName}, thank you for contacting ${companyName || 'us'}! How can we assist you?`);
    buttons.push({
      text: '💬 Chat on WhatsApp',
      url: `https://wa.me/${waDigits}?text=${prefilledMsg}`
    });
  }
  if (appUrl && lead.id) {
    buttons.push({
      text: '📋 Open in CRM',
      url: `${appUrl.replace(/\/+$/, '')}/leads/${lead.id}`
    });
  }

  return {
    text: lines.join('\n'),
    reply_markup: buttons.length > 0 ? { inline_keyboard: [buttons] } : undefined
  };
}

async function postTelegramMessage(botToken, chatId, { text, reply_markup }) {
  const cleanToken = String(botToken || '').trim();
  const url = `https://api.telegram.org/bot${encodeURIComponent(cleanToken)}/sendMessage`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        ...(reply_markup ? { reply_markup } : {})
      })
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok && data?.ok, status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
}

async function detectTelegramChats(botToken) {
  const cleanToken = String(botToken || '').trim();
  if (!cleanToken) throw new Error('Telegram Bot Token is required.');

  const url = `https://api.telegram.org/bot${encodeURIComponent(cleanToken)}/getUpdates?limit=30`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.ok) {
      throw new Error(data?.description || `Telegram API returned HTTP ${res.status}`);
    }

    const seen = new Map();
    for (const upd of (data.result || [])) {
      const msg = upd.message || upd.channel_post || upd.my_chat_member;
      const chat = msg?.chat;
      if (chat?.id) {
        const idStr = String(chat.id);
        const label = chat.title || [chat.first_name, chat.last_name].filter(Boolean).join(' ') || chat.username || idStr;
        seen.set(idStr, { id: idStr, label, type: chat.type || 'private' });
      }
    }
    return Array.from(seen.values());
  } finally {
    clearTimeout(timer);
  }
}

async function sendLeadTelegramForward({
  company,
  companyId,
  lead,
  skipDuplicateCheck = false
} = {}) {
  try {
    if (!lead) {
      return { sent: false, skipped: true, reason: 'Lead data is required' };
    }

    let targetCompany = company;
    if (!targetCompany && (companyId || lead.company_id)) {
      targetCompany = await Company.findByPk(companyId || lead.company_id);
    }

    if (!targetCompany || !targetCompany.telegram_lead_forward_enabled) {
      return { sent: false, skipped: true, reason: 'Telegram lead forwarding disabled' };
    }

    const botToken = String(targetCompany.telegram_bot_token || '').trim();
    const chatIds = parseTelegramChatIds(targetCompany.telegram_chat_ids);
    if (!botToken || chatIds.length === 0) {
      return { sent: false, skipped: true, reason: 'Missing Telegram Bot Token or Chat ID(s)' };
    }

    if (!skipDuplicateCheck && lead.id) {
      const recent = await LeadActivity.findOne({
        where: {
          lead_id: lead.id,
          action: 'Telegram Lead Forwarded',
          created_at: { [Op.gte]: new Date(Date.now() - 12 * 60 * 60 * 1000) }
        }
      });
      if (recent) {
        return { sent: false, skipped: true, reason: 'Lead already forwarded to Telegram within 12h' };
      }
    }

    const payload = buildTelegramLeadMessage({
      lead,
      companyName: targetCompany.company_name || 'CRM',
      defaultCountryCode: targetCompany.whatsapp_default_country_code || '91',
      appUrl: process.env.NEXT_PUBLIC_APP_URL || ''
    });

    const dispatched = [];
    const failures = [];
    for (const chatId of chatIds) {
      const res = await postTelegramMessage(botToken, chatId, payload);
      if (res.ok) {
        dispatched.push({ chatId, messageId: res.data?.result?.message_id || null });
      } else {
        failures.push({ chatId, error: res.data?.description || `HTTP ${res.status}` });
      }
    }

    if (lead.id && dispatched.length > 0) {
      await LeadActivity.create({
        lead_id: lead.id,
        user_id: null,
        action: 'Telegram Lead Forwarded',
        description: `Lead alert with 1-tap WhatsApp link sent via Telegram to ${dispatched.map(d => d.chatId).join(', ')}`
      }).catch(() => {});
    } else if (lead.id && failures.length > 0) {
      await LeadActivity.create({
        lead_id: lead.id,
        user_id: null,
        action: 'Telegram Lead Forward Failed',
        description: `Failed sending Telegram alert to ${failures[0].chatId}: ${failures[0].error}`
      }).catch(() => {});
    }

    return {
      sent: dispatched.length > 0,
      recipients: dispatched,
      failures
    };
  } catch (err) {
    console.error('[Telegram Forward] Unexpected error:', err);
    return { sent: false, error: err.message };
  }
}

module.exports = {
  escapeTelegramHtml,
  parseTelegramChatIds,
  buildTelegramLeadMessage,
  postTelegramMessage,
  detectTelegramChats,
  sendLeadTelegramForward
};
