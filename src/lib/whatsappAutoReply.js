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
 * Sends a Meta template message, gracefully falling back across 2 -> 1 -> 0 body parameters
 * if Meta rejects with error #132000 (parameter count mismatch).
 */
async function sendMetaTemplateWithParamFallback({
  phoneNumberId,
  accessToken,
  to,
  templateName,
  languageCode,
  leadName,
  companyName
}) {
  const paramSets = [
    [
      { type: 'text', text: leadName || 'Customer' },
      { type: 'text', text: companyName || 'Our Team' }
    ],
    [{ type: 'text', text: leadName || 'Customer' }],
    []
  ];

  let lastResult = null;
  for (const params of paramSets) {
    const payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'template',
      template: {
        name: templateName,
        language: { code: languageCode || 'en_US' },
        ...(params.length > 0
          ? { components: [{ type: 'body', parameters: params }] }
          : {})
      }
    };

    const res = await postMetaWhatsAppMessage(phoneNumberId, accessToken, payload);
    lastResult = res;
    if (res.ok && !res.data?.error) {
      return res;
    }

    const errCode = Number(res.data?.error?.code || 0);
    // 132000 = template parameter count mismatch; retry with fewer parameters
    if (errCode !== 132000) {
      return res;
    }
  }
  return lastResult;
}

/**
 * Triggers an automated WhatsApp reply via Meta WhatsApp Cloud API when a lead arrives.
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
    if (!lead || !lead.phone) {
      return { sent: false, skipped: true, reason: 'Lead has no phone number' };
    }

    let targetCompany = company;
    if (!targetCompany && (companyId || lead.company_id)) {
      targetCompany = await Company.findByPk(companyId || lead.company_id);
    }

    if (!targetCompany || !targetCompany.whatsapp_auto_reply_enabled) {
      return { sent: false, skipped: true, reason: 'WhatsApp auto-reply disabled for company' };
    }

    const phoneNumberId = targetCompany.whatsapp_phone_number_id;
    const accessToken = targetCompany.whatsapp_access_token;
    if (!phoneNumberId || !accessToken) {
      return { sent: false, skipped: true, reason: 'Missing WhatsApp Phone Number ID or Access Token' };
    }

    const recipient = normalizeWhatsAppRecipient(lead.phone, targetCompany.whatsapp_default_country_code || '91');
    if (!recipient) {
      return { sent: false, skipped: true, reason: `Invalid phone number format: ${lead.phone}` };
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
        return { sent: false, skipped: true, reason: 'Auto-reply already sent within last 12h' };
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
      return { sent: false, skipped: true, reason: 'No approved WhatsApp template configured' };
    }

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
      return { sent: true, recipient, modeUsed, messageId: waMessageId };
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

    return { sent: false, error: errMsg, errorCode: errCode };
  } catch (err) {
    console.error('[WhatsApp Auto-Reply] Unexpected error:', err);
    return { sent: false, error: err.message };
  }
}

module.exports = {
  normalizeWhatsAppRecipient,
  renderMessageTemplate,
  postMetaWhatsAppMessage,
  sendMetaTemplateWithParamFallback,
  sendLeadWhatsAppAutoReply
};
