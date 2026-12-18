const { NextResponse } = require('next/server');
const { Company } = require('@/models');
const { withApiAuth } = require('@/lib/apiGuard');

async function getHandler(request) {
  try {
    const user = request.user;
    const companyId = request.companyId || user.company_id;

    let company = null;
    if (companyId) {
      company = await Company.findByPk(companyId);
    } else if (user.role === 'super_admin') {
      company = await Company.findOne({ order: [['id', 'ASC']] });
    }

    return NextResponse.json({
      enabled: Boolean(company?.voip_enabled),
      provider: company?.voip_provider || 'freeswitch',
      didNumber: company?.voip_did_number || null,
      dialplanContext: company?.voip_dialplan_context || 'crm-outbound',
      serverConfigured: Boolean(company?.voip_server_url),
      agentPhone: user.phone || ''
    });
  } catch (error) {
    console.error('GET VoIP Status Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export const GET = withApiAuth(getHandler);
