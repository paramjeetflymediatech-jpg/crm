const { Op } = require('sequelize');
const { Company, LeadActivity } = require('../models');

const WA_GRAPH_VERSION = process.env.FACEBOOK_GRAPH_API_VERSION || 'v21.0';

/**
 * Formats an arbitrary phone string into international digits without '+' for Meta Cloud API.
 */
function normalizeWhatsAppRecipient(rawPhone, defaultCountryCode = '91') {
  if (!rawPhone) return null;
  let digits = String(rawPhone).replace(/[^0-9]/g, '');
  if (!digits) return null;

  // Strip international 00 prefix
  if (digits.startsWith('00') && digits.length > 10) {
    digits = digits.slice(2);
  }
  // Strip local trunk 0 prefix (e.g. 09876543210 -> 9876543210)
  if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }

  const cc = String(defaultCountryCode || '91').replace(/[^0-9]/g, '') || '91';
  if (digits.length === 10) {
    digits = `${cc}${digits}`;
  }

  if (digits.length < 10 || digits.length > 15) {
    return null;
  }
  return digits;
}

function renderMessageTemplate(templateText, { leadName, companyName }) {
  const safeName = leadName || 'there';
  const safeCompany = companyName || 'our team';
  return String(templateText)
    .replace(/\{\{\s*name\s*\}\}/gi, safeName)
    .replace(/\{\{\s*company\s*\}\}/gi, safeCompany);
}

async function postMetaWhatsAppMessage(phoneNumberId, accessToken, body) {
  const cleanPhoneId = String(phoneNumberId).trim();
  const cleanToken = String(accessToken).replace(/\s+/g, '');
  const url = `https://graph.facebook.com/${WA_GRAPH_VERSION}/${encodeURIComponent(cleanPhoneId)}/messages`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${cleanToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body),
      signal: controller.signal
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Sends a Meta template message, gracefully falling back across decreasing parameter counts
 * if Meta rejects with error #132000 (parameter count mismatch).
 */
async function sendMetaTemplateWithParams({
  phoneNumberId,
  accessToken,
  to,
  templateName,
  languageCode,
  paramCandidates = []
}) {
  const primaryLang = (languageCode || 'en_US').trim() || 'en_US';
  const langCandidates = [primaryLang];
  for (const fallbackLang of ['en_US', 'en', 'en_GB']) {
    if (!langCandidates.includes(fallbackLang)) langCandidates.push(fallbackLang);
  }

  const paramSets = [];
  for (let len = paramCandidates.length; len >= 0; len--) {
    paramSets.push(paramCandidates.slice(0, len));
  }

  let lastResult = null;
  for (const lang of langCandidates) {
    let translationMissing = false;
    for (const params of paramSets) {
      const payload = {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to,
        type: 'template',
        template: {
          name: templateName,
          language: { code: lang },
          ...(params.length > 0
            ? { components: [{ type: 'body', parameters: params.map(v => ({ type: 'text', text: String(v || 'N/A').slice(0, 250) })) }] }
            : {})
        }
      };

      const res = await postMetaWhatsAppMessage(phoneNumberId, accessToken, payload);
      lastResult = res;
      if (res.ok && !res.data?.error) {
        return res;
      }

      const errCode = Number(res.data?.error?.code || 0);
      if (errCode === 132001) {
        // Translation for this language code does not exist; try next fallback language
        translationMissing = true;
        break;
      }
      // 132000 = template parameter count mismatch; retry with fewer parameters
      if (errCode !== 132000) {
        return res;
      }
    }
    if (!translationMissing) {
      return lastResult;
    }
  }
  return lastResult;
}

async function sendMetaTemplateWithParamFallback({
  phoneNumberId,
  accessToken,
  to,
  templateName,
  languageCode,
  leadName,
  companyName
}) {
  return await sendMetaTemplateWithParams({
    phoneNumberId,
    accessToken,
    to,
    templateName,
    languageCode,
    paramCandidates: [leadName || 'Customer', companyName || 'Our Team']
  });
}

function parseForwardRecipientNumbers(rawNumbers, defaultCountryCode = '91') {
  if (!rawNumbers) return [];
  const tokens = String(rawNumbers)
    .split(/[\n,;]+/)
    .map(s => s.trim())
    .filter(Boolean);
  const unique = [];
  for (const tok of tokens) {
    const normalized = normalizeWhatsAppRecipient(tok, defaultCountryCode);
    if (normalized && !unique.includes(normalized)) {
      unique.push(normalized);
    }
  }
  return unique;
}

function buildLeadForwardSummaryText({ lead, companyName }) {
  const leadName = `${lead.first_name || ''} ${lead.last_name || ''}`.trim() || 'New Lead';
  const lines = [
    `*New Lead Received - ${companyName || 'CRM'}*`,
    `Name: ${leadName}`,
    `Phone: ${lead.phone || 'Not provided'}`,
    ...(lead.email ? [`Email: ${lead.email}`] : []),
    `Source: ${lead.source || 'Direct'}`,
    ...(lead.subject ? [`Subject: ${String(lead.subject).slice(0, 120)}`] : []),
    ...(lead.message ? [`Message: ${String(lead.message).slice(0, 350)}`] : [])
  ];
  return lines.join('\n');
}

async function sendLeadWhatsAppForward({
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

    if (!targetCompany || !targetCompany.whatsapp_lead_forward_enabled) {
      return { sent: false, skipped: true, reason: 'Team WhatsApp lead forwarding disabled' };
    }

    const phoneNumberId = targetCompany.whatsapp_phone_number_id;
    const accessToken = targetCompany.whatsapp_access_token;
    if (!phoneNumberId || !accessToken) {
      return { sent: false, skipped: true, reason: 'Missing WhatsApp Phone Number ID or Access Token' };
    }

    const recipients = parseForwardRecipientNumbers(
      targetCompany.whatsapp_lead_forward_numbers,
      targetCompany.whatsapp_default_country_code || '91'
    );
    if (recipients.length === 0) {
      return { sent: false, skipped: true, reason: 'No valid forwarding WhatsApp numbers configured' };
    }

    if (!skipDuplicateCheck && lead.id) {
      const recentForward = await LeadActivity.findOne({
        where: {
          lead_id: lead.id,
          action: 'WhatsApp Lead Forwarded',
          created_at: { [Op.gte]: new Date(Date.now() - 12 * 60 * 60 * 1000) }
        }
      });
      if (recentForward) {
        return { sent: false, skipped: true, reason: 'Lead already forwarded within last 12h' };
      }
    }

    const leadName = `${lead.first_name || ''} ${lead.last_name || ''}`.trim() || 'New Lead';
    const companyName = targetCompany.company_name || 'CRM';
    const forwardTemplate = (targetCompany.whatsapp_lead_forward_template_name || '').trim();
    const languageCode = (targetCompany.whatsapp_template_language || 'en_US').trim();
    const summaryText = buildLeadForwardSummaryText({ lead, companyName });
    const detailSnippet = [lead.subject, lead.message, lead.email].filter(Boolean).join(' - ') || 'No additional notes';

    const dispatched = [];
    const failures = [];

    for (const to of recipients) {
      let apiResult;
      if (forwardTemplate) {
        apiResult = await sendMetaTemplateWithParams({
          phoneNumberId,
          accessToken,
          to,
          templateName: forwardTemplate,
          languageCode,
          paramCandidates: [leadName, lead.phone || 'N/A', lead.source || 'Direct', detailSnippet]
        });
      } else {
        apiResult = await postMetaWhatsAppMessage(phoneNumberId, accessToken, {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to,
          type: 'text',
          text: { preview_url: false, body: summaryText }
        });
      }

      if (apiResult?.ok && !apiResult?.data?.error) {
        dispatched.push({ to, messageId: apiResult.data?.messages?.[0]?.id || 'accepted' });
      } else {
        failures.push({
          to,
          error: apiResult?.data?.error?.message || `HTTP ${apiResult?.status || 'error'}`,
          code: apiResult?.data?.error?.code
        });
      }
    }

    if (lead.id && dispatched.length > 0) {
      await LeadActivity.create({
        lead_id: lead.id,
        user_id: null,
        action: 'WhatsApp Lead Forwarded',
        description: `Lead details forwarded on WhatsApp to ${dispatched.map(d => `+${d.to}`).join(', ')}`
      }).catch(() => {});
    } else if (lead.id && failures.length > 0) {
      await LeadActivity.create({
        lead_id: lead.id,
        user_id: null,
        action: 'WhatsApp Lead Forward Failed',
        description: `Failed forwarding lead to ${failures.map(f => `+${f.to}`).join(', ')}: ${failures[0].error}`
      }).catch(() => {});
    }

    return {
      sent: dispatched.length > 0,
      recipients: dispatched,
      failures,
      modeUsed: forwardTemplate ? `template:${forwardTemplate}` : 'text'
    };
  } catch (err) {
    console.error('[WhatsApp Forward] Unexpected error:', err);
    return { sent: false, error: err.message };
  }
}

/**
 * Triggers an automated WhatsApp reply to the customer AND forwards lead details
 * to the company's configured WhatsApp numbers when enabled.
 *
 * - For inbound Meta Cloud API WhatsApp chats (`isInboundWhatsAppChat = true`), sends a free-form
 *   text reply inside the 24-hour customer service window (or falls back to template if configured).
 * - For non-WhatsApp lead sources (Contact Form, Facebook Ads, Justdial, Website Widget, Manual),
 *   Meta requires an approved Template Message (`whatsapp_template_name`).
 */
async function sendLeadWhatsAppAutoReply({
  company,
  companyId,
  lead,
  isInboundWhatsAppChat = false,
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

    if (!targetCompany) {
      return { sent: false, skipped: true, reason: 'Company not found' };
    }

    const forwardPromise = targetCompany.whatsapp_lead_forward_enabled
      ? sendLeadWhatsAppForward({ company: targetCompany, lead, skipDuplicateCheck })
      : Promise.resolve({ sent: false, skipped: true, reason: 'Team WhatsApp lead forwarding disabled' });

    if (!lead.phone) {
      const forwardResult = await forwardPromise;
      return { sent: false, skipped: true, reason: 'Lead has no phone number', forwardResult };
    }

    if (!targetCompany.whatsapp_auto_reply_enabled) {
      const forwardResult = await forwardPromise;
      return { sent: false, skipped: true, reason: 'WhatsApp auto-reply disabled for company', forwardResult };
    }

    const phoneNumberId = targetCompany.whatsapp_phone_number_id;
    const accessToken = targetCompany.whatsapp_access_token;
    if (!phoneNumberId || !accessToken) {
      const forwardResult = await forwardPromise;
      return { sent: false, skipped: true, reason: 'Missing WhatsApp Phone Number ID or Access Token', forwardResult };
    }

    const recipient = normalizeWhatsAppRecipient(lead.phone, targetCompany.whatsapp_default_country_code || '91');
    if (!recipient) {
      const forwardResult = await forwardPromise;
      return { sent: false, skipped: true, reason: `Invalid phone number format: ${lead.phone}`, forwardResult };
    }

    // Prevent spamming the same lead within 12 hours on duplicate webhook/form retries
    if (!skipDuplicateCheck && lead.id) {
      const recentAutoReply = await LeadActivity.findOne({
        where: {
          lead_id: lead.id,
          action: 'WhatsApp Auto-Reply Sent',
          created_at: { [Op.gte]: new Date(Date.now() - 12 * 60 * 60 * 1000) }
        }
      });
      if (recentAutoReply) {
        const forwardResult = await forwardPromise;
        return { sent: false, skipped: true, reason: 'Auto-reply already sent within last 12h', forwardResult };
      }
    }

    const leadName = `${lead.first_name || ''} ${lead.last_name || ''}`.trim() || 'there';
    const companyName = targetCompany.company_name || 'Our Team';
    const templateName = (targetCompany.whatsapp_template_name || '').trim();
    const languageCode = (targetCompany.whatsapp_template_language || 'en_US').trim();
    const welcomeText = (targetCompany.whatsapp_welcome_message || '').trim();

    let apiResult;
    let modeUsed;

    if (isInboundWhatsAppChat) {
      const textBody = welcomeText
        ? renderMessageTemplate(welcomeText, { leadName, companyName })
        : `Hi ${leadName}, thank you for messaging ${companyName}! We have received your enquiry and our team will reply shortly.`;

      modeUsed = 'text';
      apiResult = await postMetaWhatsAppMessage(phoneNumberId, accessToken, {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: recipient,
        type: 'text',
        text: { preview_url: false, body: textBody }
      });
    } else if (templateName) {
      modeUsed = `template:${templateName}`;
      apiResult = await sendMetaTemplateWithParamFallback({
        phoneNumberId,
        accessToken,
        to: recipient,
        templateName,
        languageCode,
        leadName,
        companyName
      });
    } else {
      // No approved template configured; cannot initiate out-of-window Meta WhatsApp conversation safely
      if (lead.id) {
        await LeadActivity.create({
          lead_id: lead.id,
          user_id: null,
          action: 'WhatsApp Auto-Reply Skipped',
          description: 'WhatsApp auto-reply is enabled, but no Approved Template Name is configured in Settings → WhatsApp for non-chat lead sources.'
        }).catch(() => {});
      }
      const forwardResult = await forwardPromise;
      return { sent: false, skipped: true, reason: 'No approved WhatsApp template configured', forwardResult };
    }

    const forwardResult = await forwardPromise;

    if (apiResult?.ok && !apiResult?.data?.error) {
      const waMessageId = apiResult.data?.messages?.[0]?.id || 'accepted';
      if (lead.id) {
        await LeadActivity.create({
          lead_id: lead.id,
          user_id: null,
          action: 'WhatsApp Auto-Reply Sent',
          description: `Instant WhatsApp auto-reply (${modeUsed}) sent to +${recipient} • Message ID: ${waMessageId}`
        }).catch(() => {});
      }
      return { sent: true, recipient, modeUsed, messageId: waMessageId, forwardResult };
    }

    const errMsg = apiResult?.data?.error?.message || `Meta Graph API returned HTTP ${apiResult?.status || 'error'}`;
    const errCode = apiResult?.data?.error?.code;
    console.warn(`[WhatsApp Auto-Reply] Failed for lead #${lead.id || 'test'} (+${recipient}):`, errMsg);

    if (lead.id) {
      await LeadActivity.create({
        lead_id: lead.id,
        user_id: null,
        action: 'WhatsApp Auto-Reply Failed',
        description: `Failed to send WhatsApp auto-reply to +${recipient}: ${errMsg}${errCode ? ` (Code ${errCode})` : ''}`
      }).catch(() => {});
    }

    return { sent: false, error: errMsg, errorCode: errCode, forwardResult };
  } catch (err) {
    console.error('[WhatsApp Auto-Reply] Unexpected error:', err);
    return { sent: false, error: err.message };
  }
}

module.exports = {
  normalizeWhatsAppRecipient,
  renderMessageTemplate,
  parseForwardRecipientNumbers,
  buildLeadForwardSummaryText,
  postMetaWhatsAppMessage,
  sendMetaTemplateWithParams,
  sendMetaTemplateWithParamFallback,
  sendLeadWhatsAppForward,
  sendLeadWhatsAppAutoReply
};
