const { NextResponse } = require('next/server');
const { Company, AuditLog } = require('@/models');
const { withApiAuth } = require('@/lib/apiGuard');
const { resolveTargetCompanyId, getSocialDashboardData } = require('@/lib/socialReports');

async function getHandler(request) {
  try {
    const user = request.user;
    const targetCompanyId = await resolveTargetCompanyId(request, null, { allowAll: true });

    let companies = [];
    if (user.role === 'super_admin') {
      companies = await Company.findAll({
        attributes: ['id', 'company_name', 'status'],
        order: [['company_name', 'ASC']]
      });
    }

    if (!targetCompanyId) {
      return NextResponse.json({
        company: null,
        companies: companies.map(c => c.toJSON()),
        accounts: [],
        summary: {
          overall: { totalLikes: 0, totalViews: 0, totalFollowers: 0, totalPosts: 0 },
          platforms: {
            facebook: { likes: 0, followers: 0, views: 0, posts: 0 },
            instagram: { likes: 0, followers: 0, views: 0, posts: 0 },
            youtube: { likes: 0, subscribers: 0, views: 0, posts: 0 }
          }
        },
        monthlyReport: [],
        monthlyTotals: {},
        recentPosts: [],
        syncLogs: [],
        syncAlerts: [],
        oauthConfigured: {
          meta: Boolean(process.env.FACEBOOK_APP_ID && process.env.FACEBOOK_APP_SECRET),
          youtube: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)
        }
      });
    }

    const { searchParams } = new URL(request.url);
    const startDate = searchParams.get('startDate') || '';
    const endDate = searchParams.get('endDate') || '';
    const platform = searchParams.get('platform') || 'all';

    const dashboard = await getSocialDashboardData({
      companyId: targetCompanyId,
      startDate,
      endDate,
      platform
    });

    return NextResponse.json({
      ...dashboard,
      companies: companies.map(c => c.toJSON()),
      oauthConfigured: {
        meta: Boolean(process.env.FACEBOOK_APP_ID && process.env.FACEBOOK_APP_SECRET),
        youtube: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)
      }
    }, {
      headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' }
    });
  } catch (error) {
    console.error('GET /api/social/dashboard Error:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

async function patchHandler(request) {
  try {
    const user = request.user;
    if (user.role === 'staff') {
      return NextResponse.json({ error: 'Forbidden: Staff cannot update sync settings.' }, { status: 403 });
    }

    const body = await request.json();
    const targetCompanyId = await resolveTargetCompanyId(request, body.company_id);
    if (!targetCompanyId || targetCompanyId === 'all') {
      return NextResponse.json({ error: 'Please select a specific company to update its sync schedule.' }, { status: 400 });
    }

    const allowed = ['1h', '6h', '12h', '24h', 'manual'];
    if (!allowed.includes(body.social_sync_interval)) {
      return NextResponse.json({ error: 'Invalid sync interval. Choose 1h, 6h, 12h, 24h, or manual.' }, { status: 400 });
    }

    const company = await Company.findByPk(targetCompanyId);
    if (!company) {
      return NextResponse.json({ error: 'Company not found.' }, { status: 404 });
    }

    await company.update({ social_sync_interval: body.social_sync_interval });

    const ip = request.headers.get('x-forwarded-for') || '127.0.0.1';
    await AuditLog.create({
      company_id: company.id,
      user_id: user.id,
      action: 'Social Sync Interval Updated',
      module: 'Social Media',
      ip_address: ip
    });

    return NextResponse.json({
      success: true,
      social_sync_interval: company.social_sync_interval
    });
  } catch (error) {
    console.error('PATCH /api/social/dashboard Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export const GET = withApiAuth(getHandler);
export const PATCH = withApiAuth(patchHandler);
