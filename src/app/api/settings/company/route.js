const { NextResponse } = require('next/server');
const { Company, AuditLog } = require('@/models');
const { withApiAuth } = require('@/lib/apiGuard');
const { companySettingsSchema } = require('@/validations/schemas');
const crypto = require('crypto');

async function getHandler(request) {
  try {
    const user = request.user;
    const companyId = request.companyId;

    if (user.role === 'staff') {
      return NextResponse.json({ error: 'Forbidden: Staff cannot access company settings.' }, { status: 403 });
    }

    let targetCompanyId = user.role === 'super_admin'
      ? (request.nextUrl.searchParams.get('companyId') || user.company_id || companyId)
      : (companyId || user.company_id);

    // If super admin and no specific company requested, fallback to first active company
    if (!targetCompanyId && user.role === 'super_admin') {
      const firstCompany = await Company.findOne({ order: [['id', 'ASC']] });
      if (firstCompany) {
        targetCompanyId = firstCompany.id;
      }
    }

    if (!targetCompanyId) {
      return NextResponse.json({ company: null });
    }

    const company = await Company.findByPk(targetCompanyId);
    if (!company) {
      return NextResponse.json({ error: 'Company not found.' }, { status: 404 });
    }

    return NextResponse.json({ company }, {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate'
      }
    });
  } catch (error) {
    console.error('GET Company Settings Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

async function putHandler(request) {
  try {
    const user = request.user;
    const companyId = request.companyId;

    if (user.role === 'staff') {
      return NextResponse.json({ error: 'Forbidden: Staff cannot modify company settings.' }, { status: 403 });
    }

    const body = await request.json();

    let targetCompanyId = user.role === 'super_admin'
      ? (body.company_id || body.id || request.nextUrl.searchParams.get('companyId') || user.company_id || companyId)
      : (companyId || user.company_id || body.company_id || body.id);

    // If super admin and still no company id, fallback to first active company
    if (!targetCompanyId && user.role === 'super_admin') {
      const firstCompany = await Company.findOne({ order: [['id', 'ASC']] });
      if (firstCompany) {
        targetCompanyId = firstCompany.id;
      }
    }

    if (!targetCompanyId) {
      return NextResponse.json({ error: 'Company ID is required.' }, { status: 400 });
    }

    const company = await Company.findByPk(targetCompanyId);
    if (!company) {
      return NextResponse.json({ error: 'Company not found.' }, { status: 404 });
    }

    // Validate body
    const validation = companySettingsSchema.safeParse(body);
    if (!validation.success) {
      const errorMsg = validation.error.issues.map(e => `${e.path.join('.') || 'field'}: ${e.message}`).join(', ');
      return NextResponse.json({ error: errorMsg }, { status: 400 });
    }

    const { 
      company_name, 
      website, 
      email, 
      phone, 
      logo, 
      facebook_page_id, 
      facebook_access_token,
      whatsapp_auto_reply_enabled,
      whatsapp_phone_number_id,
      whatsapp_access_token,
      whatsapp_template_name,
      whatsapp_template_language,
      whatsapp_welcome_message,
      whatsapp_default_country_code,
      whatsapp_lead_forward_enabled,
      whatsapp_lead_forward_numbers,
      whatsapp_lead_forward_template_name,
      telegram_lead_forward_enabled,
      telegram_bot_token,
      telegram_chat_ids,
      voip_provider,
      voip_server_url,
      voip_api_key,
      voip_webhook_secret,
      voip_did_number,
      voip_dialplan_context
    } = validation.data;

    const canEditVoip = user.role === 'super_admin' || Boolean(company.voip_enabled);

    // Update fields (preserve existing if omitted or empty during partial updates like logo)
    await company.update({
      company_name: company_name || company.company_name,
      website: website !== undefined ? (website || null) : company.website,
      email: email !== undefined ? (email || null) : company.email,
      phone: phone !== undefined ? (phone || null) : company.phone,
      logo: logo !== undefined ? (logo || null) : company.logo,
      facebook_page_id: facebook_page_id !== undefined ? (facebook_page_id || null) : company.facebook_page_id,
      facebook_access_token: facebook_access_token !== undefined ? (facebook_access_token || null) : company.facebook_access_token,
      whatsapp_auto_reply_enabled: whatsapp_auto_reply_enabled !== undefined ? Boolean(whatsapp_auto_reply_enabled) : company.whatsapp_auto_reply_enabled,
      whatsapp_phone_number_id: whatsapp_phone_number_id !== undefined ? (whatsapp_phone_number_id || null) : company.whatsapp_phone_number_id,
      whatsapp_access_token: whatsapp_access_token !== undefined ? (whatsapp_access_token || null) : company.whatsapp_access_token,
      whatsapp_template_name: whatsapp_template_name !== undefined ? (whatsapp_template_name || null) : company.whatsapp_template_name,
      whatsapp_template_language: whatsapp_template_language !== undefined ? (whatsapp_template_language || 'en_US') : company.whatsapp_template_language,
      whatsapp_welcome_message: whatsapp_welcome_message !== undefined ? (whatsapp_welcome_message || null) : company.whatsapp_welcome_message,
      whatsapp_default_country_code: whatsapp_default_country_code !== undefined ? (whatsapp_default_country_code || '91') : company.whatsapp_default_country_code,
      whatsapp_lead_forward_enabled: whatsapp_lead_forward_enabled !== undefined ? Boolean(whatsapp_lead_forward_enabled) : company.whatsapp_lead_forward_enabled,
      whatsapp_lead_forward_numbers: whatsapp_lead_forward_numbers !== undefined ? (whatsapp_lead_forward_numbers || null) : company.whatsapp_lead_forward_numbers,
      whatsapp_lead_forward_template_name: whatsapp_lead_forward_template_name !== undefined ? (whatsapp_lead_forward_template_name || null) : company.whatsapp_lead_forward_template_name,
      telegram_lead_forward_enabled: telegram_lead_forward_enabled !== undefined ? Boolean(telegram_lead_forward_enabled) : company.telegram_lead_forward_enabled,
      telegram_bot_token: telegram_bot_token !== undefined ? (telegram_bot_token || null) : company.telegram_bot_token,
      telegram_chat_ids: telegram_chat_ids !== undefined ? (telegram_chat_ids || null) : company.telegram_chat_ids,
      ...(canEditVoip ? {
        voip_provider: voip_provider || company.voip_provider,
        voip_server_url: voip_server_url !== undefined ? (voip_server_url ? String(voip_server_url).trim().replace(/\/+$/, '') : null) : company.voip_server_url,
        voip_api_key: voip_api_key !== undefined ? (voip_api_key || null) : company.voip_api_key,
        voip_webhook_secret: voip_webhook_secret !== undefined ? (voip_webhook_secret || null) : company.voip_webhook_secret,
        voip_did_number: voip_did_number !== undefined ? (voip_did_number || null) : company.voip_did_number,
        voip_dialplan_context: voip_dialplan_context || company.voip_dialplan_context
      } : {})
    });

    // Write audit log
    const ip = request.headers.get('x-forwarded-for') || '127.0.0.1';
    await AuditLog.create({
      company_id: company.id,
      user_id: user.id,
      action: 'Company Settings Updated',
      module: 'Settings',
      ip_address: ip
    });

    return NextResponse.json({
      success: true,
      message: 'Company settings updated successfully.',
      company
    }, {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate'
      }
    });

  } catch (error) {
    console.error('PUT Company Settings Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

// Regenerate API Key endpoint
async function postHandler(request) {
  try {
    const user = request.user;
    const companyId = request.companyId;

    if (user.role === 'staff') {
      return NextResponse.json({ error: 'Forbidden: Staff cannot regenerate API keys.' }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    let targetCompanyId = user.role === 'super_admin'
      ? (body.company_id || body.id || request.nextUrl.searchParams.get('companyId') || user.company_id || companyId)
      : (companyId || user.company_id || body.company_id || body.id);

    if (!targetCompanyId && user.role === 'super_admin') {
      const firstCompany = await Company.findOne({ order: [['id', 'ASC']] });
      if (firstCompany) {
        targetCompanyId = firstCompany.id;
      }
    }

    if (!targetCompanyId) {
      return NextResponse.json({ error: 'Company ID is required.' }, { status: 400 });
    }

    const company = await Company.findByPk(targetCompanyId);
    if (!company) {
      return NextResponse.json({ error: 'Company not found.' }, { status: 404 });
    }

    // Generate random API key
    const newApiKey = `${company.company_name.toLowerCase().replace(/[^a-z0-9]/g, '')}_wp_key_${crypto.randomBytes(16).toString('hex')}`;
    
    await company.update({ api_key: newApiKey });

    // Write audit log
    const ip = request.headers.get('x-forwarded-for') || '127.0.0.1';
    await AuditLog.create({
      company_id: company.id,
      user_id: user.id,
      action: 'API Key Regenerated',
      module: 'Settings',
      description: `WordPress integration API key regenerated by ${user.name}.`,
      ip_address: ip
    });

    return NextResponse.json({
      success: true,
      message: 'WordPress API key regenerated successfully.',
      api_key: newApiKey
    });

  } catch (error) {
    console.error('POST Regenerate API Key Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export const GET = withApiAuth(getHandler);
export const PUT = withApiAuth(putHandler);
export const POST = withApiAuth(postHandler);
