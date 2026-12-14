const { NextResponse } = require('next/server');
const jwt = require('jsonwebtoken');
const { SocialAccount, AuditLog } = require('@/models');
const { withApiAuth } = require('@/lib/apiGuard');
const { resolveTargetCompanyId } = require('@/lib/socialReports');
const { syncCompanySocialMedia } = require('@/lib/socialSync');

const FB_GRAPH_VERSION = process.env.FACEBOOK_GRAPH_API_VERSION || 'v21.0';
const JWT_SECRET = process.env.JWT_SECRET || 'super_secret_crm_jwt_access_token_key_2026';

function getAppBaseUrl(request) {
  if (process.env.NEXT_PUBLIC_APP_URL) return process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, '');
  const u = new URL(request.url);
  return `${u.protocol}//${u.host}`;
}

/**
 * POST /api/social/oauth/[provider] — generates OAuth authorization URL
 */
async function postHandler(request, { params }) {
  try {
    const user = request.user;
    if (user.role === 'staff') {
      return NextResponse.json({ error: 'Forbidden: Staff cannot connect social accounts.' }, { status: 403 });
    }

    const { provider } = await params;
    const body = await request.json().catch(() => ({}));
    const targetCompanyId = await resolveTargetCompanyId(request, body.company_id);
    if (!targetCompanyId) {
      return NextResponse.json({ error: 'Company ID is required.' }, { status: 400 });
    }

    const baseUrl = getAppBaseUrl(request);
    const state = jwt.sign(
      { companyId: targetCompanyId, userId: user.id, provider },
      JWT_SECRET,
      { expiresIn: '15m' }
    );

    if (provider === 'meta' || provider === 'facebook' || provider === 'instagram') {
      const appId = process.env.FACEBOOK_APP_ID;
      const appSecret = process.env.FACEBOOK_APP_SECRET;
      if (!appId || !appSecret) {
        return NextResponse.json({
          error: 'Meta OAuth is not configured on the server (missing FACEBOOK_APP_ID / FACEBOOK_APP_SECRET). Please use Page ID & Access Token connection instead.'
        }, { status: 400 });
      }
      const redirectUri = `${baseUrl}/api/social/oauth/meta`;
      const scopes = [
        'pages_show_list',
        'pages_read_engagement',
        'read_insights',
        'instagram_basic',
        'instagram_manage_insights'
      ].join(',');
      const authUrl = `https://www.facebook.com/${FB_GRAPH_VERSION}/dialog/oauth?client_id=${encodeURIComponent(appId)}&redirect_uri=${encodeURIComponent(redirectUri)}&state=${encodeURIComponent(state)}&scope=${encodeURIComponent(scopes)}`;
      return NextResponse.json({ url: authUrl });
    }

    if (provider === 'youtube' || provider === 'google') {
      const clientId = process.env.GOOGLE_CLIENT_ID;
      const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
      if (!clientId || !clientSecret) {
        return NextResponse.json({
          error: 'Google OAuth is not configured on the server (missing GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET). Please use Channel ID & YouTube API Key connection instead.'
        }, { status: 400 });
      }
      const redirectUri = `${baseUrl}/api/social/oauth/youtube`;
      const scopes = 'https://www.googleapis.com/auth/youtube.readonly';
      const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=${encodeURIComponent(scopes)}&access_type=offline&prompt=consent&state=${encodeURIComponent(state)}`;
      return NextResponse.json({ url: authUrl });
    }

    return NextResponse.json({ error: `Unsupported OAuth provider: ${provider}` }, { status: 400 });
  } catch (error) {
    console.error('POST /api/social/oauth Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * GET /api/social/oauth/[provider] — OAuth callback handler
 */
export async function GET(request, { params }) {
  const { provider } = await params;
  const baseUrl = getAppBaseUrl(request);
  const redirectWithMsg = (query) => NextResponse.redirect(`${baseUrl}/social-media?${query}`);

  try {
    const { searchParams } = new URL(request.url);
    const code = searchParams.get('code');
    const stateToken = searchParams.get('state');
    const oauthError = searchParams.get('error_description') || searchParams.get('error');

    if (oauthError) {
      return redirectWithMsg(`oauth_error=${encodeURIComponent(oauthError)}`);
    }
    if (!code || !stateToken) {
      return redirectWithMsg('oauth_error=Missing+authorization+code+or+state');
    }

    let decoded;
    try {
      decoded = jwt.verify(stateToken, JWT_SECRET);
    } catch {
      return redirectWithMsg('oauth_error=OAuth+session+expired.+Please+try+again.');
    }

    const { companyId, userId } = decoded;

    if (provider === 'meta' || provider === 'facebook' || provider === 'instagram') {
      const appId = process.env.FACEBOOK_APP_ID;
      const appSecret = process.env.FACEBOOK_APP_SECRET;
      const redirectUri = `${baseUrl}/api/social/oauth/meta`;

      const tokenRes = await fetch(
        `https://graph.facebook.com/${FB_GRAPH_VERSION}/oauth/access_token?client_id=${encodeURIComponent(appId)}&redirect_uri=${encodeURIComponent(redirectUri)}&client_secret=${encodeURIComponent(appSecret)}&code=${encodeURIComponent(code)}`
      );
      const tokenData = await tokenRes.json();
      if (!tokenRes.ok || !tokenData.access_token) {
        return redirectWithMsg(`oauth_error=${encodeURIComponent(tokenData.error?.message || 'Failed to exchange Meta token')}`);
      }

      // Exchange for long-lived user token
      let userToken = tokenData.access_token;
      try {
        const llRes = await fetch(
          `https://graph.facebook.com/${FB_GRAPH_VERSION}/oauth/access_token?grant_type=fb_exchange_token&client_id=${encodeURIComponent(appId)}&client_secret=${encodeURIComponent(appSecret)}&fb_exchange_token=${encodeURIComponent(userToken)}`
        );
        const llData = await llRes.json();
        if (llRes.ok && llData.access_token) userToken = llData.access_token;
      } catch {
        // continue with short-lived token
      }

      // Fetch managed Facebook Pages & linked Instagram Business Accounts
      const pagesRes = await fetch(
        `https://graph.facebook.com/${FB_GRAPH_VERSION}/me/accounts?fields=id,name,access_token,fan_count,followers_count,link,picture{url},instagram_business_account{id,username,name,followers_count,media_count,profile_picture_url}&access_token=${encodeURIComponent(userToken)}`
      );
      const pagesData = await pagesRes.json();
      const pages = pagesData.data || [];

      if (pages.length === 0) {
        return redirectWithMsg('oauth_error=No+Facebook+Pages+found+for+this+account.');
      }

      for (const page of pages) {
        const pageToken = page.access_token || userToken;
        const [fbAcc] = await SocialAccount.findOrCreate({
          where: { company_id: companyId, platform: 'facebook', external_account_id: String(page.id) },
          defaults: {
            company_id: companyId,
            platform: 'facebook',
            external_account_id: String(page.id),
            account_name: page.name,
            account_url: page.link || `https://www.facebook.com/${page.id}`,
            profile_picture_url: page.picture?.data?.url || null,
            access_token: pageToken,
            followers_count: Number(page.followers_count ?? page.fan_count ?? 0),
            likes_count: Number(page.fan_count ?? 0),
            status: 'connected',
            is_active: true
          }
        });
        await fbAcc.update({
          account_name: page.name,
          access_token: pageToken,
          followers_count: Number(page.followers_count ?? page.fan_count ?? 0),
          status: 'connected',
          is_active: true,
          last_error_message: null
        });

        if (page.instagram_business_account?.id) {
          const ig = page.instagram_business_account;
          const [igAcc] = await SocialAccount.findOrCreate({
            where: { company_id: companyId, platform: 'instagram', external_account_id: String(ig.id) },
            defaults: {
              company_id: companyId,
              platform: 'instagram',
              external_account_id: String(ig.id),
              account_name: ig.name || (ig.username ? `@${ig.username}` : 'Instagram Business'),
              account_handle: ig.username ? `@${ig.username}` : null,
              account_url: ig.username ? `https://www.instagram.com/${ig.username}/` : null,
              profile_picture_url: ig.profile_picture_url || null,
              access_token: pageToken,
              followers_count: Number(ig.followers_count || 0),
              posts_count: Number(ig.media_count || 0),
              status: 'connected',
              is_active: true
            }
          });
          await igAcc.update({
            account_name: ig.name || (ig.username ? `@${ig.username}` : 'Instagram Business'),
            access_token: pageToken,
            followers_count: Number(ig.followers_count || 0),
            status: 'connected',
            is_active: true,
            last_error_message: null
          });
        }
      }

      await syncCompanySocialMedia(companyId, { triggerType: 'manual' });
      await AuditLog.create({
        company_id: companyId,
        user_id: userId,
        action: 'Meta OAuth Connected',
        module: 'Social Media'
      });

      return redirectWithMsg('oauth_connected=meta');
    }

    if (provider === 'youtube' || provider === 'google') {
      const clientId = process.env.GOOGLE_CLIENT_ID;
      const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
      const redirectUri = `${baseUrl}/api/social/oauth/youtube`;

      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code'
        }).toString()
      });
      const tokenData = await tokenRes.json();
      if (!tokenRes.ok || !tokenData.access_token) {
        return redirectWithMsg(`oauth_error=${encodeURIComponent(tokenData.error_description || 'Failed to exchange Google token')}`);
      }

      const chRes = await fetch(
        'https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics,contentDetails&mine=true',
        { headers: { Authorization: `Bearer ${tokenData.access_token}` } }
      );
      const chData = await chRes.json();
      const channel = chData.items?.[0];
      if (!channel) {
        return redirectWithMsg('oauth_error=No+YouTube+channel+found+for+this+Google+account.');
      }

      const [ytAcc] = await SocialAccount.findOrCreate({
        where: { company_id: companyId, platform: 'youtube', external_account_id: channel.id },
        defaults: {
          company_id: companyId,
          platform: 'youtube',
          external_account_id: channel.id,
          account_name: channel.snippet?.title,
          account_handle: channel.snippet?.customUrl || null,
          account_url: `https://www.youtube.com/channel/${channel.id}`,
          profile_picture_url: channel.snippet?.thumbnails?.medium?.url || null,
          access_token: tokenData.access_token,
          refresh_token: tokenData.refresh_token || null,
          token_expires_at: tokenData.expires_in ? new Date(Date.now() + tokenData.expires_in * 1000) : null,
          followers_count: Number(channel.statistics?.subscriberCount || 0),
          total_views: Number(channel.statistics?.viewCount || 0),
          posts_count: Number(channel.statistics?.videoCount || 0),
          status: 'connected',
          is_active: true
        }
      });
      await ytAcc.update({
        account_name: channel.snippet?.title,
        access_token: tokenData.access_token,
        refresh_token: tokenData.refresh_token || ytAcc.refresh_token,
        token_expires_at: tokenData.expires_in ? new Date(Date.now() + tokenData.expires_in * 1000) : ytAcc.token_expires_at,
        followers_count: Number(channel.statistics?.subscriberCount || 0),
        total_views: Number(channel.statistics?.viewCount || 0),
        posts_count: Number(channel.statistics?.videoCount || 0),
        status: 'connected',
        is_active: true,
        last_error_message: null
      });

      await syncCompanySocialMedia(companyId, { accountId: ytAcc.id, triggerType: 'manual' });
      await AuditLog.create({
        company_id: companyId,
        user_id: userId,
        action: 'YouTube OAuth Connected',
        module: 'Social Media'
      });

      return redirectWithMsg('oauth_connected=youtube');
    }

    return redirectWithMsg('oauth_error=Unsupported+provider');
  } catch (error) {
    console.error('GET /api/social/oauth callback Error:', error);
    return redirectWithMsg(`oauth_error=${encodeURIComponent(error.message || 'OAuth callback failed')}`);
  }
}

export const POST = withApiAuth(postHandler);
