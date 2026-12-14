const { NextResponse } = require('next/server');
const { AuditLog } = require('@/models');
const { withApiAuth } = require('@/lib/apiGuard');
const { resolveTargetCompanyId, importSocialExcel } = require('@/lib/socialReports');

async function postHandler(request) {
  try {
    const user = request.user;
    if (user.role === 'staff') {
      return NextResponse.json({ error: 'Forbidden: Only administrators can import historical Excel data.' }, { status: 403 });
    }

    const formData = await request.formData();
    const file = formData.get('file');
    const explicitCompanyId = formData.get('companyId');
    const targetCompanyId = await resolveTargetCompanyId(request, explicitCompanyId);

    if (!targetCompanyId) {
      return NextResponse.json({ error: 'Company ID is required.' }, { status: 400 });
    }

    if (!file || typeof file.arrayBuffer !== 'function') {
      return NextResponse.json({ error: 'Please upload a valid .xlsx Excel file.' }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const result = await importSocialExcel({
      companyId: targetCompanyId,
      buffer
    });

    const ip = request.headers.get('x-forwarded-for') || '127.0.0.1';
    await AuditLog.create({
      company_id: targetCompanyId,
      user_id: user.id,
      action: 'Social Historical Excel Imported',
      module: 'Social Media',
      ip_address: ip
    });

    return NextResponse.json({
      success: true,
      ...result
    });
  } catch (error) {
    console.error('POST /api/social/import Error:', error);
    return NextResponse.json({ error: error.message || 'Failed to import Excel file.' }, { status: 400 });
  }
}

export const POST = withApiAuth(postHandler);
