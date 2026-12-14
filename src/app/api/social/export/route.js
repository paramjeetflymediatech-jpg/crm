const { NextResponse } = require('next/server');
const { withApiAuth } = require('@/lib/apiGuard');
const { resolveTargetCompanyId, buildSocialExportWorkbook } = require('@/lib/socialReports');

async function getHandler(request) {
  try {
    const targetCompanyId = await resolveTargetCompanyId(request, null, { allowAll: true });
    if (!targetCompanyId) {
      return NextResponse.json({ error: 'Company ID is required.' }, { status: 400 });
    }

    const { searchParams } = new URL(request.url);
    const type = searchParams.get('type') || 'monthly';
    const platform = searchParams.get('platform') || 'all';
    const startDate = searchParams.get('startDate') || '';
    const endDate = searchParams.get('endDate') || '';

    const allowedTypes = ['monthly', 'historical', 'platform', 'posts'];
    const safeType = allowedTypes.includes(type) ? type : 'monthly';

    const { buffer, filename } = await buildSocialExportWorkbook({
      companyId: targetCompanyId,
      type: safeType,
      platform,
      startDate,
      endDate
    });

    return new Response(buffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store'
      }
    });
  } catch (error) {
    console.error('GET /api/social/export Error:', error);
    return NextResponse.json({ error: error.message || 'Export failed.' }, { status: 500 });
  }
}

export const GET = withApiAuth(getHandler);
