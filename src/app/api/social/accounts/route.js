const { NextResponse } = require('next/server');
const { SocialAccount, Company, AuditLog } = require('@/models');
const { withApiAuth } = require('@/lib/apiGuard');
const { socialAccountSchema } = require('@/validations/schemas');
const { resolveTargetCompanyId, sanitizeAccount } = require('@/lib/socialReports');
const { testAccountConnection, syncSingleSocialAccount, recalculateCompanyMonthlyMetrics } = require('@/lib/socialSync');

async function getHandler(request) {
  try {
    const targetCompanyId = await resolveTargetCompanyId(request);
    if (!targetCompanyId) {
      return NextResponse.json({ accounts: [] });
    }

    const accounts = await SocialAccount.findAll({
      where: { company_id: targetCompanyId },
      order: [['platform', 'ASC'], ['id', 'ASC']]
    });

    return NextResponse.json({
      accounts: accounts.map(sanitizeAccount)
    });
  } catch (error) {
    console.error('GET /api/social/accounts Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

async function postHandler(request) {
  try {
    const user = request.user;
    if (user.role === 'staff') {
      return NextResponse.json({ error: 'Forbidden: Staff cannot connect social accounts.' }, { status: 403 });
    }

    const body = await request.json();
    const targetCompanyId = await resolveTargetCompanyId(request, body.company_id);
    if (!targetCompanyId) {
      return NextResponse.json({ error: 'Company ID is required.' }, { status: 400 });
    }

    // Optional reuse of Facebook Lead Ads credentials saved in /settings
    if (body.useCompanyFacebookSettings && (body.platform === 'facebook' || body.platform === 'instagram')) {
      const comp = await Company.findByPk(targetCompanyId, {
        attributes: ['id', 'facebook_page_id', 'facebook_access_token']
      });
      if (!comp?.facebook_access_token) {
        return NextResponse.json({
          error: 'No Facebook Page Access Token is saved in Settings → Facebook Ads for this company.'
        }, { status: 400 });
      }
      if (!body.access_token) {
        body.access_token = comp.facebook_access_token;
      }
      if (body.platform === 'facebook' && !body.external_account_id && comp.facebook_page_id) {
        body.external_account_id = comp.facebook_page_id;
      }
    }

    const validation = socialAccountSchema.safeParse(body);
    if (!validation.success) {
      const msg = validation.error.issues.map(i => `${i.path.join('.') || 'field'}: ${i.message}`).join(', ');
      return NextResponse.json({ error: msg }, { status: 400 });
    }

    const data = validation.data;

    // Test connection against official platform API
    let profile;
    try {
      profile = await testAccountConnection(data.platform, {
        external_account_id: data.external_account_id,
        access_token: data.access_token || '',
        api_key: data.api_key || ''
      });
    } catch (apiErr) {
      return NextResponse.json({
        error: apiErr.message || 'Connection test failed.',
        code: apiErr.code || 'CONNECTION_FAILED'
      }, { status: apiErr.httpStatus && apiErr.httpStatus >= 400 && apiErr.httpStatus < 500 ? apiErr.httpStatus : 400 });
    }

    // If testOnly flag is set, return verified profile without saving
    if (body.testOnly) {
      return NextResponse.json({
        success: true,
        verified: true,
        profile
      });
    }

    const existing = await SocialAccount.findOne({
      where: {
        company_id: targetCompanyId,
        platform: data.platform,
        external_account_id: profile.external_account_id
      }
    });

    const payload = {
      company_id: targetCompanyId,
      platform: data.platform,
      external_account_id: profile.external_account_id,
      account_name: data.account_name || profile.account_name,
      account_handle: data.account_handle || profile.account_handle || null,
      account_url: profile.account_url || null,
      profile_picture_url: profile.profile_picture_url || null,
      access_token: profile.resolved_access_token || data.access_token || (existing?.access_token || null),
      refresh_token: data.refresh_token || (existing?.refresh_token || null),
      api_key: data.api_key || (existing?.api_key || null),
      status: 'connected',
      is_active: true,
      followers_count: profile.followers_count || 0,
      likes_count: profile.likes_count || 0,
      total_views: profile.total_views || 0,
      posts_count: profile.posts_count || 0,
      last_error_message: null,
      metadata: {
        ...(existing?.metadata || {}),
        ...(profile.linked_instagram ? { linked_instagram: profile.linked_instagram } : {}),
        ...(profile.uploads_playlist_id ? { uploads_playlist_id: profile.uploads_playlist_id } : {}),
        ...(profile.user_access_token ? { user_access_token: profile.user_access_token } : {})
      }
    };

    let account;
    if (existing) {
      await existing.update(payload);
      account = existing;
    } else {
      account = await SocialAccount.create(payload);
    }

    // Optionally auto-link Instagram Business Account discovered from Facebook Page
    let linkedIgAccount = null;
    const effectiveFbToken = profile.resolved_access_token || data.access_token;
    if (data.platform === 'facebook' && body.autoLinkInstagram && profile.linked_instagram?.id && effectiveFbToken) {
      const ig = profile.linked_instagram;
      const existingIg = await SocialAccount.findOne({
        where: {
          company_id: targetCompanyId,
          platform: 'instagram',
          external_account_id: String(ig.id)
        }
      });
      const igPayload = {
        company_id: targetCompanyId,
        platform: 'instagram',
        external_account_id: String(ig.id),
        account_name: ig.name || (ig.username ? `@${ig.username}` : 'Instagram Business'),
        account_handle: ig.username ? `@${ig.username}` : null,
        account_url: ig.username ? `https://www.instagram.com/${ig.username}/` : null,
        profile_picture_url: ig.profile_picture_url || null,
        access_token: effectiveFbToken,
        status: 'connected',
        is_active: true,
        followers_count: Number(ig.followers_count || 0),
        posts_count: Number(ig.media_count || 0),
        last_error_message: null,
        metadata: {
          ...(existingIg?.metadata || {}),
          ...(profile.user_access_token ? { user_access_token: profile.user_access_token } : {})
        }
      };
      if (existingIg) {
        await existingIg.update(igPayload);
        linkedIgAccount = existingIg;
      } else {
        linkedIgAccount = await SocialAccount.create(igPayload);
      }
    }

    // Perform initial sync right away if requested (default true)
    let initialSync = null;
    if (body.syncNow !== false) {
      initialSync = await syncSingleSocialAccount(account, 'manual', { fullHistory: true });
      if (linkedIgAccount) {
        await syncSingleSocialAccount(linkedIgAccount, 'manual', { fullHistory: true });
      }
      await recalculateCompanyMonthlyMetrics(targetCompanyId);
      await account.reload();
    }

    const ip = request.headers.get('x-forwarded-for') || '127.0.0.1';
    await AuditLog.create({
      company_id: targetCompanyId,
      user_id: user.id,
      action: `Social Account Connected (${data.platform})`,
      module: 'Social Media',
      ip_address: ip
    });

    return NextResponse.json({
      success: true,
      account: sanitizeAccount(account),
      linkedInstagram: linkedIgAccount ? sanitizeAccount(linkedIgAccount) : null,
      initialSync
    }, { status: existing ? 200 : 201 });
  } catch (error) {
    console.error('POST /api/social/accounts Error:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

async function putHandler(request) {
  try {
    const user = request.user;
    if (user.role === 'staff') {
      return NextResponse.json({ error: 'Forbidden: Staff cannot modify social accounts.' }, { status: 403 });
    }

    const body = await request.json();
    if (!body.id) {
      return NextResponse.json({ error: 'Account ID is required.' }, { status: 400 });
    }

    const targetCompanyId = await resolveTargetCompanyId(request, body.company_id);
    const account = await SocialAccount.findOne({
      where: { id: Number(body.id), company_id: targetCompanyId }
    });
    if (!account) {
      return NextResponse.json({ error: 'Social account not found.' }, { status: 404 });
    }

    // Explicit disconnect action
    if (body.action === 'disconnect') {
      await account.update({
        status: 'disconnected',
        is_active: false,
        last_error_message: 'Account manually disconnected by administrator.'
      });
      return NextResponse.json({ success: true, account: sanitizeAccount(account) });
    }

    // Reconnect / credential update
    const nextExternalId = body.external_account_id !== undefined ? body.external_account_id : account.external_account_id;
    const nextToken = body.access_token ? body.access_token : account.access_token;
    const nextApiKey = body.api_key ? body.api_key : account.api_key;

    let syncResult = null;
    if (body.verify !== false && (body.access_token || body.api_key || body.external_account_id || body.action === 'reconnect')) {
      try {
        const profile = await testAccountConnection(account.platform, {
          external_account_id: nextExternalId,
          access_token: nextToken || '',
          api_key: nextApiKey || ''
        });
        await account.update({
          external_account_id: profile.external_account_id,
          account_name: body.account_name || profile.account_name,
          account_handle: body.account_handle !== undefined ? body.account_handle : profile.account_handle,
          account_url: profile.account_url || account.account_url,
          profile_picture_url: profile.profile_picture_url || account.profile_picture_url,
          access_token: profile.resolved_access_token || nextToken,
          api_key: nextApiKey,
          status: 'connected',
          is_active: body.is_active !== undefined ? Boolean(body.is_active) : true,
          followers_count: profile.followers_count || account.followers_count,
          last_error_message: null,
          metadata: {
            ...(account.metadata || {}),
            ...(profile.linked_instagram ? { linked_instagram: profile.linked_instagram } : {}),
            ...(profile.uploads_playlist_id ? { uploads_playlist_id: profile.uploads_playlist_id } : {}),
            ...(profile.user_access_token ? { user_access_token: profile.user_access_token } : {})
          }
        });

        if (body.syncNow !== false) {
          syncResult = await syncSingleSocialAccount(account, 'manual', { fullHistory: Boolean(body.fullHistory) });
          await recalculateCompanyMonthlyMetrics(targetCompanyId);
          await account.reload();
        }
      } catch (apiErr) {
        return NextResponse.json({ error: apiErr.message || 'Verification failed.' }, { status: 400 });
      }
    } else {
      await account.update({
        account_name: body.account_name ?? account.account_name,
        account_handle: body.account_handle ?? account.account_handle,
        is_active: body.is_active !== undefined ? Boolean(body.is_active) : account.is_active
      });
    }

    return NextResponse.json({ success: true, account: sanitizeAccount(account), syncResult });
  } catch (error) {
    console.error('PUT /api/social/accounts Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

async function deleteHandler(request) {
  try {
    const user = request.user;
    if (user.role === 'staff') {
      return NextResponse.json({ error: 'Forbidden: Staff cannot delete social accounts.' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const targetCompanyId = await resolveTargetCompanyId(request);

    if (!id || !targetCompanyId) {
      return NextResponse.json({ error: 'Account ID and Company ID are required.' }, { status: 400 });
    }

    const account = await SocialAccount.findOne({
      where: { id: Number(id), company_id: targetCompanyId }
    });
    if (!account) {
      return NextResponse.json({ error: 'Social account not found.' }, { status: 404 });
    }

    await account.destroy();

    const ip = request.headers.get('x-forwarded-for') || '127.0.0.1';
    await AuditLog.create({
      company_id: targetCompanyId,
      user_id: user.id,
      action: `Social Account Removed (${account.platform})`,
      module: 'Social Media',
      ip_address: ip
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/social/accounts Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export const GET = withApiAuth(getHandler);
export const POST = withApiAuth(postHandler);
export const PUT = withApiAuth(putHandler);
export const DELETE = withApiAuth(deleteHandler);
