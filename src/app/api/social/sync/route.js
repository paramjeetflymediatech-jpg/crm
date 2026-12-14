const { NextResponse } = require('next/server');
const { Company, SocialAccount } = require('@/models');
const { withApiAuth } = require('@/lib/apiGuard');
const { resolveTargetCompanyId } = require('@/lib/socialReports');
const { syncCompanySocialMedia } = require('@/lib/socialSync');

async function postHandler(request) {
  try {
    const user = request.user;
    if (user.role === 'staff') {
      return NextResponse.json({ error: 'Forbidden: Only administrators can trigger manual synchronization.' }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const targetCompanyId = await resolveTargetCompanyId(request, body.company_id, { allowAll: true });

    if (!targetCompanyId) {
      return NextResponse.json({ error: 'Company ID is required.' }, { status: 400 });
    }

    if (targetCompanyId === 'all') {
      const companies = await Company.findAll({
        where: { status: 'active' },
        include: [{ model: SocialAccount, where: { is_active: true }, required: true }]
      });
      if (companies.length === 0) {
        return NextResponse.json({
          companyId: 'all',
          syncedAt: new Date(),
          totalAccounts: 0,
          results: [],
          overallStatus: 'no_accounts'
        });
      }
      const allResults = [];
      for (const comp of companies) {
        const res = await syncCompanySocialMedia(comp.id, {
          platform: body.platform || 'all',
          triggerType: 'manual',
          fullHistory: Boolean(body.fullHistory)
        });
        allResults.push(...(res.results || []));
      }
      const successes = allResults.filter(r => r.status === 'success').length;
      const failures = allResults.filter(r => r.status === 'failed').length;
      return NextResponse.json({
        companyId: 'all',
        syncedAt: new Date(),
        totalAccounts: allResults.length,
        successes,
        failures,
        overallStatus: failures === 0 ? 'success' : successes > 0 ? 'partial' : 'failed',
        results: allResults
      });
    }

    const summary = await syncCompanySocialMedia(targetCompanyId, {
      accountId: body.accountId ? Number(body.accountId) : null,
      platform: body.platform || 'all',
      triggerType: 'manual',
      fullHistory: Boolean(body.fullHistory)
    });

    return NextResponse.json(summary);
  } catch (error) {
    console.error('POST /api/social/sync Error:', error);
    return NextResponse.json({ error: error.message || 'Synchronization failed.' }, { status: 500 });
  }
}

export const POST = withApiAuth(postHandler);
