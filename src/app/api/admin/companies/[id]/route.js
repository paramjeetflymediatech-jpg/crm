const { NextResponse } = require('next/server');
const { Company, AuditLog } = require('@/models');
const { withApiAuth } = require('@/lib/apiGuard');
const crypto = require('crypto');

async function putHandler(request, { params }) {
  try {
    const { id } = await params;
    const currentUser = request.user;

    // Enforce Super Admin
    if (currentUser.role !== 'super_admin') {
      return NextResponse.json({ error: 'Forbidden: Super Admin access required.' }, { status: 403 });
    }

    const company = await Company.findByPk(id);
    if (!company) {
      return NextResponse.json({ error: 'Company not found.' }, { status: 404 });
    }

    const body = await request.json();
    const {
      company_name,
      website,
      email,
      phone,
      subscription_plan,
      status,
      voip_enabled,
      voip_provider,
      voip_server_url,
      voip_api_key,
      voip_webhook_secret,
      voip_did_number,
      voip_dialplan_context
    } = body;

    // Track status modifications
    const changedFields = [];
    if (status && status !== company.status) {
      changedFields.push(`status updated from "${company.status}" to "${status}"`);
    }
    if (subscription_plan && subscription_plan !== company.subscription_plan) {
      changedFields.push(`subscription updated from "${company.subscription_plan}" to "${subscription_plan}"`);
    }
    if (voip_enabled !== undefined && Boolean(voip_enabled) !== Boolean(company.voip_enabled)) {
      changedFields.push(`Cloud VoIP ${voip_enabled ? 'enabled' : 'disabled'}`);
    }

    const nextVoipEnabled = voip_enabled !== undefined ? Boolean(voip_enabled) : company.voip_enabled;
    let nextWebhookSecret = voip_webhook_secret !== undefined ? (voip_webhook_secret || null) : company.voip_webhook_secret;
    if (nextVoipEnabled && !nextWebhookSecret) {
      nextWebhookSecret = `voip_sec_${crypto.randomBytes(16).toString('hex')}`;
    }

    await company.update({
      company_name: company_name || company.company_name,
      website: website !== undefined ? website : company.website,
      email: email !== undefined ? email : company.email,
      phone: phone !== undefined ? phone : company.phone,
      subscription_plan: subscription_plan || company.subscription_plan,
      status: status || company.status,
      voip_enabled: nextVoipEnabled,
      voip_provider: voip_provider || company.voip_provider,
      voip_server_url: voip_server_url !== undefined ? (voip_server_url ? String(voip_server_url).trim().replace(/\/+$/, '') : null) : company.voip_server_url,
      voip_api_key: voip_api_key !== undefined ? (voip_api_key || null) : company.voip_api_key,
      voip_webhook_secret: nextWebhookSecret,
      voip_did_number: voip_did_number !== undefined ? (voip_did_number || null) : company.voip_did_number,
      voip_dialplan_context: voip_dialplan_context || company.voip_dialplan_context
    });

    // Write audit log
    const ip = request.headers.get('x-forwarded-for') || '127.0.0.1';
    await AuditLog.create({
      company_id: company.id,
      user_id: currentUser.id,
      action: 'Company Status Updated',
      module: 'Admin',
      description: `Company "${company.company_name}" updated by ${currentUser.name}: ${changedFields.join(', ') || 'No plan changes'}.`,
      ip_address: ip
    });

    return NextResponse.json({
      success: true,
      message: 'Company settings updated successfully.',
      company
    });

  } catch (error) {
    console.error('PUT Admin Company Detail Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export const PUT = withApiAuth(putHandler);
