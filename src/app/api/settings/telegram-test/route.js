const { NextResponse } = require('next/server');
const { Company } = require('@/models');
const { withApiAuth } = require('@/lib/apiGuard');
const { detectTelegramChats, sendLeadTelegramForward } = require('@/lib/telegramLeadForward');

async function resolveTargetCompany(request, explicitCompanyId = null) {
  const user = request.user;
  const targetCompanyId = user.role === 'super_admin'
    ? (explicitCompanyId || request.nextUrl.searchParams.get('companyId') || user.company_id || request.companyId)
    : (request.companyId || user.company_id);

  if (!targetCompanyId) return null;
  return await Company.findByPk(targetCompanyId);
}

async function getHandler(request) {
  try {
    const user = request.user;
    if (user.role === 'staff') {
      return NextResponse.json({ error: 'Forbidden: Staff cannot configure Telegram alerts.' }, { status: 403 });
    }

    const company = await resolveTargetCompany(request);
    const botToken = (request.nextUrl.searchParams.get('botToken') || company?.telegram_bot_token || '').trim();
    if (!botToken) {
      return NextResponse.json({ error: 'Enter your Telegram Bot Token first.' }, { status: 400 });
    }

    const chats = await detectTelegramChats(botToken);
    return NextResponse.json({ success: true, chats });
  } catch (error) {
    return NextResponse.json({ error: error.message || 'Failed detecting Telegram chats.' }, { status: 400 });
  }
}

async function postHandler(request) {
  try {
    const user = request.user;
    if (user.role === 'staff') {
      return NextResponse.json({ error: 'Forbidden: Staff cannot test Telegram alerts.' }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const company = await resolveTargetCompany(request, body.company_id);
    if (!company) {
      return NextResponse.json({ error: 'Company not found.' }, { status: 404 });
    }

    const botToken = (body.telegram_bot_token || company.telegram_bot_token || '').trim();
    const chatIds = (body.telegram_chat_ids || company.telegram_chat_ids || '').trim();

    if (!botToken || !chatIds) {
      return NextResponse.json({
        error: 'Both Telegram Bot Token and at least one Chat ID are required.'
      }, { status: 400 });
    }

    const result = await sendLeadTelegramForward({
      company: {
        ...company.toJSON(),
        telegram_lead_forward_enabled: true,
        telegram_bot_token: botToken,
        telegram_chat_ids: chatIds
      },
      lead: {
        id: 1,
        first_name: 'Test',
        last_name: 'Lead',
        phone: '+919888484310',
        email: 'lead@example.com',
        source: 'WordPress Website',
        subject: 'Consultation Inquiry',
        message: 'Sample lead alert with 1-tap Chat on WhatsApp button.'
      },
      skipDuplicateCheck: true
    });

    if (result.sent) {
      return NextResponse.json({
        success: true,
        message: `Test lead alert sent to Telegram Chat ID(s): ${result.recipients.map(r => r.chatId).join(', ')}!`
      });
    }

    return NextResponse.json({
      error: result.failures?.[0]?.error || result.reason || result.error || 'Failed sending Telegram test alert.'
    }, { status: 400 });
  } catch (error) {
    console.error('POST /api/settings/telegram-test Error:', error);
    return NextResponse.json({ error: error.message || 'Failed sending Telegram test.' }, { status: 500 });
  }
}

export const GET = withApiAuth(getHandler);
export const POST = withApiAuth(postHandler);
