const { NextResponse } = require('next/server');
const { Op } = require('sequelize');
const { Company, Lead, User } = require('@/models');
const {
  matchPhoneLast10,
  normalizeDialNumber,
  verifyAnyWebhookSecret
} = require('@/lib/voip');

function buildBridgeEndpoint(dialTarget, trunkGateway = 'my_sip_trunk') {
  const clean = String(dialTarget || '').trim();
  if (!clean) return null;
  if (/^sip:/i.test(clean)) return `sofia/external/${clean.replace(/^sip:/i, '')}`;
  if (/^\d{2,6}$/.test(clean)) return `user/${clean}`;
  return `sofia/gateway/${trunkGateway}/${clean}`;
}

/**
 * Dynamic Inbound DID Routing Lookup for FreeSWITCH
 *
 * GET /api/calls/voip/route?did=+911615001234&caller=+919876543210&format=bridge
 * Auth: header `x-voip-secret` matching company.voip_webhook_secret
 */
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const did = String(searchParams.get('did') || '').trim();
    const caller = String(searchParams.get('caller') || '').trim();
    const trunk = String(searchParams.get('trunk') || 'my_sip_trunk').trim();
    const format = String(searchParams.get('format') || 'json').toLowerCase();
    const providedSecret =
      request.headers.get('x-voip-secret') ||
      searchParams.get('secret') ||
      '';

    const didLast10 = matchPhoneLast10(did);
    if (!didLast10) {
      if (format === 'bridge') return new NextResponse('', { status: 400 });
      return NextResponse.json({ error: 'Valid did parameter is required.' }, { status: 400 });
    }

    const company = await Company.findOne({
      where: {
        voip_enabled: true,
        voip_did_number: { [Op.like]: `%${didLast10}` }
      }
    });

    if (!company) {
      if (format === 'bridge') return new NextResponse('', { status: 404 });
      return NextResponse.json({ error: 'No VoIP company configured for this DID.' }, { status: 404 });
    }

    if (!verifyAnyWebhookSecret(providedSecret, company.voip_webhook_secret)) {
      if (format === 'bridge') return new NextResponse('', { status: 401 });
      return NextResponse.json({ error: 'Unauthorized: Invalid VoIP secret.' }, { status: 401 });
    }

    const countryCode = company.whatsapp_default_country_code || '91';
    const rawTargets = [];
    const pushTarget = (rawPhone) => {
      const normalized = normalizeDialNumber(rawPhone, countryCode);
      if (normalized && !rawTargets.includes(normalized)) {
        rawTargets.push(normalized);
      }
    };

    // 1. Prioritize the Lead's assigned sales rep if caller matches an existing Lead
    let matchedLead = null;
    const callerLast10 = matchPhoneLast10(caller);
    if (callerLast10) {
      matchedLead = await Lead.findOne({
        where: {
          company_id: company.id,
          phone: { [Op.like]: `%${callerLast10}` }
        },
        include: [{
          model: User,
          as: 'AssignedUser',
          attributes: ['id', 'name', 'phone', 'status'],
          required: false
        }],
        order: [['updated_at', 'DESC']]
      });

      if (matchedLead?.AssignedUser?.status === 'active' && matchedLead.AssignedUser.phone) {
        pushTarget(matchedLead.AssignedUser.phone);
      }
    }

    // 2. Fallback / ring-all active company admins & staff who have phone numbers configured
    const activeUsers = await User.findAll({
      where: {
        company_id: company.id,
        status: 'active',
        phone: { [Op.ne]: null }
      },
      attributes: ['id', 'name', 'phone', 'role'],
      order: [['role', 'ASC'], ['id', 'ASC']]
    });

    for (const u of activeUsers) {
      if (rawTargets.length >= 5) break;
      pushTarget(u.phone);
    }

    // 3. Fallback to Company workspace phone if no user phones set
    if (rawTargets.length === 0 && company.phone) {
      pushTarget(company.phone);
    }

    const bridgeEndpoints = rawTargets
      .map((t) => buildBridgeEndpoint(t, trunk))
      .filter(Boolean);
    const bridgeString = bridgeEndpoints.join(',');

    if (format === 'bridge') {
      return new NextResponse(bridgeString, {
        status: 200,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    }

    return NextResponse.json({
      found: true,
      company_id: company.id,
      company_name: company.company_name,
      lead_id: matchedLead ? matchedLead.id : null,
      targets: rawTargets,
      bridge_string: bridgeString
    });
  } catch (error) {
    console.error('GET /api/calls/voip/route Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
