const { NextResponse } = require('next/server');
const { Company } = require('@/models');
const { withApiAuth } = require('@/lib/apiGuard');
const {
  normalizeWhatsAppRecipient,
  postMetaWhatsAppMessage,
  sendMetaTemplateWithParamFallback,
  renderMessageTemplate
} = require('@/lib/whatsappAutoReply');

async function postHandler(request) {
  try {
    const user = request.user;
    if (user.role === 'staff') {
      return NextResponse.json({ error: 'Forbidden: Staff cannot test WhatsApp Cloud API settings.' }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const targetCompanyId = user.role === 'super_admin'
      ? (body.company_id || user.company_id || request.companyId)
      : (request.companyId || user.company_id);

    const company = targetCompanyId ? await Company.findByPk(targetCompanyId) : null;
    if (!company) {
      return NextResponse.json({ error: 'Company not found.' }, { status: 404 });
    }

    const phoneNumberId = (body.whatsapp_phone_number_id || company.whatsapp_phone_number_id || '').trim();
    const accessToken = (body.whatsapp_access_token || company.whatsapp_access_token || '').trim();
    const defaultCountryCode = (body.whatsapp_default_country_code || company.whatsapp_default_country_code || '91').trim();
    const templateName = (body.whatsapp_template_name !== undefined ? body.whatsapp_template_name : (company.whatsapp_template_name || '')).trim();
    const languageCode = (body.whatsapp_template_language || company.whatsapp_template_language || 'en_US').trim();
    const welcomeText = (body.whatsapp_welcome_message !== undefined ? body.whatsapp_welcome_message : (company.whatsapp_welcome_message || '')).trim();
    const mode = body.mode === 'text' ? 'text' : 'template';

    if (!phoneNumberId || !accessToken) {
      return NextResponse.json({
        error: 'WhatsApp Phone Number ID and Access Token are required to send a test message.'
      }, { status: 400 });
    }

    const recipient = normalizeWhatsAppRecipient(body.test_phone, defaultCountryCode);
    if (!recipient) {
      return NextResponse.json({
        error: 'Please enter a valid test WhatsApp phone number (10–15 digits).'
      }, { status: 400 });
    }

    let res;
    if (mode === 'text') {
      const rendered = welcomeText
        ? renderMessageTemplate(welcomeText, { leadName: user.name || 'Test User', companyName: company.company_name })
        : `Hi ${user.name || 'there'}, this is a test WhatsApp auto-reply from ${company.company_name}!`;
      res = await postMetaWhatsAppMessage(phoneNumberId, accessToken, {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: recipient,
        type: 'text',
        text: { preview_url: false, body: rendered }
      });
    } else {
      if (!templateName) {
        return NextResponse.json({
          error: 'Please enter an Approved Template Name (e.g. hello_world or your approved template) to test template sending.'
        }, { status: 400 });
      }
      res = await sendMetaTemplateWithParamFallback({
        phoneNumberId,
        accessToken,
        to: recipient,
        templateName,
        languageCode,
        leadName: user.name || 'Test Customer',
        companyName: company.company_name
      });
    }

    if (res?.ok && !res?.data?.error) {
      return NextResponse.json({
        success: true,
        message: `Test WhatsApp message sent to +${recipient}!`,
        messageId: res.data?.messages?.[0]?.id || null
      });
    }

    const errMsg = res?.data?.error?.message || `Meta Graph API error (HTTP ${res?.status || 400})`;
    return NextResponse.json({ error: errMsg, details: res?.data?.error || null }, { status: 400 });
  } catch (error) {
    console.error('POST /api/settings/whatsapp-test Error:', error);
    return NextResponse.json({ error: error.message || 'Failed to send test WhatsApp message.' }, { status: 500 });
  }
}

export const POST = withApiAuth(postHandler);
