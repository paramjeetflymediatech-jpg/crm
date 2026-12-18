const { Op } = require('sequelize');
const {
  Company,
  SocialAccount,
  SocialPost,
  SocialMonthlyMetric,
  SocialSyncLog,
  Notification,
  User
} = require('../models');
const { emitToCompany } = require('../socket/socketServer');

const FB_GRAPH_VERSION = process.env.FACEBOOK_GRAPH_API_VERSION || 'v21.0';
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatMonthKey(dateInput) {
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return null;
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

function formatMonthLabel(reportMonth) {
  const [year, monthStr] = String(reportMonth).split('-');
  const idx = parseInt(monthStr, 10) - 1;
  if (idx >= 0 && idx < 12 && year) {
    return `${MONTH_NAMES[idx]} ${year}`;
  }
  return reportMonth;
}

function parseIntervalHours(intervalStr) {
  switch (intervalStr) {
    case '1h': return 1;
    case '6h': return 6;
    case '12h': return 12;
    case '24h': return 24;
    case 'manual': return null;
    default: return 6;
  }
}

class SocialApiError extends Error {
  constructor(message, { platform, code = 'API_ERROR', httpStatus = 500, isDisconnected = false } = {}) {
    super(message);
    this.name = 'SocialApiError';
    this.platform = platform;
    this.code = String(code);
    this.httpStatus = httpStatus;
    this.isDisconnected = isDisconnected;
  }
}

async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 25000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...options,
      signal: controller.signal
    });
    const text = await res.text();
    let data = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { raw: text };
    }
    return { ok: res.ok, status: res.status, data };
  } catch (err) {
    if (err.name === 'AbortError') {
      const timeoutErr = new Error('Request timed out while contacting platform API.');
      timeoutErr.isTimeout = true;
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJsonWithRetry(url, options = {}, timeoutMs = 25000, retries = 1) {
  let lastErr = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const result = await fetchJsonWithTimeout(url, options, timeoutMs);
      if (result.status >= 500 && attempt < retries) continue;
      return result;
    } catch (err) {
      lastErr = err;
      if (attempt < retries && (err.isTimeout || err.code === 'ECONNRESET' || err.code === 'ETIMEDOUT')) {
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

function classifyMetaError(platform, status, data) {
  const err = data?.error || {};
  const code = err.code || status;
  const subcode = err.error_subcode;
  const rawMsg = err.message || `HTTP ${status} error from Meta Graph API`;

  // Code 190 / 102 = invalid/expired OAuth token; 401 = unauthorized
  if (status === 401 || code === 190 || code === 102) {
    const codeTag = `Meta ${code}${subcode ? `/${subcode}` : ''}`;
    return new SocialApiError(
      `${platform === 'instagram' ? 'Instagram' : 'Facebook'} access token is expired, invalid, or revoked (${rawMsg} [${codeTag}]). Please generate a fresh Long-Lived Page Access Token and reconnect your account.`,
      { platform, code: `META_${code}${subcode ? `_${subcode}` : ''}`, httpStatus: status, isDisconnected: true }
    );
  }

  if (code === 10 || code === 200 || status === 403) {
    return new SocialApiError(
      `Missing ${platform === 'instagram' ? 'Instagram' : 'Facebook'} API permissions: ${rawMsg}`,
      { platform, code: `META_PERM_${code}`, httpStatus: status, isDisconnected: false }
    );
  }

  if (code === 4 || code === 17 || code === 32 || code === 613 || status === 429) {
    return new SocialApiError(
      `${platform === 'instagram' ? 'Instagram' : 'Facebook'} API rate limit reached. Sync will retry automatically later.`,
      { platform, code: `META_RATE_${code}`, httpStatus: status, isDisconnected: false }
    );
  }

  return new SocialApiError(rawMsg, { platform, code: `META_${code}`, httpStatus: status, isDisconnected: false });
}

function classifyYouTubeError(status, data) {
  const err = data?.error || {};
  const reason = err?.errors?.[0]?.reason || '';
  const rawMsg = err.message || `HTTP ${status} error from YouTube Data API`;

  if (status === 401 || reason === 'authError' || reason === 'invalidCredentials') {
    return new SocialApiError(
      `YouTube authentication expired or was revoked (${rawMsg}). Please reconnect your YouTube channel.`,
      { platform: 'youtube', code: `YT_AUTH_${status}`, httpStatus: status, isDisconnected: true }
    );
  }

  if (reason === 'keyInvalid' || reason === 'accessNotConfigured') {
    return new SocialApiError(
      `YouTube API key is invalid or YouTube Data API v3 is not enabled (${rawMsg}).`,
      { platform: 'youtube', code: `YT_KEY_${reason}`, httpStatus: status, isDisconnected: true }
    );
  }

  if (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded' || status === 429) {
    return new SocialApiError(
      `YouTube Data API quota exceeded for today. Sync will resume automatically once quota resets.`,
      { platform: 'youtube', code: 'YT_QUOTA', httpStatus: status, isDisconnected: false }
    );
  }

  return new SocialApiError(rawMsg, { platform: 'youtube', code: `YT_${status}`, httpStatus: status, isDisconnected: false });
}

// ─────────────────────────────────────────────────────────────────────────────
// Facebook Graph API Connector
// ─────────────────────────────────────────────────────────────────────────────

async function resolveFacebookPageToken(pageId, rawToken) {
  const cleanToken = String(rawToken || '').replace(/\s+/g, '');
  const cleanPageId = String(pageId || '').trim();
  if (!cleanToken || !cleanPageId) return cleanToken;

  try {
    const url = `https://graph.facebook.com/${FB_GRAPH_VERSION}/${encodeURIComponent(cleanPageId)}?fields=access_token&access_token=${encodeURIComponent(cleanToken)}`;
    const { ok, data } = await fetchJsonWithTimeout(url, {}, 8000);
    if (ok && data?.access_token) {
      return String(data.access_token).trim();
    }
  } catch {
    // Ignore if token is already a Page Access Token or cannot query page token field
  }

  try {
    const accountsUrl = `https://graph.facebook.com/${FB_GRAPH_VERSION}/me/accounts?fields=id,access_token&limit=100&access_token=${encodeURIComponent(cleanToken)}`;
    const { ok, data } = await fetchJsonWithTimeout(accountsUrl, {}, 8000);
    if (ok && Array.isArray(data?.data)) {
      const matched = data.data.find((p) => String(p.id) === cleanPageId && p.access_token);
      if (matched) return String(matched.access_token).trim();
    }
  } catch {
    // Token is likely already a Page Access Token (since /me/accounts only works on User Tokens)
  }

  return cleanToken;
}

async function testFacebookConnection({ external_account_id, access_token }) {
  if (!external_account_id || !access_token) {
    throw new SocialApiError('Facebook Page ID and Access Token are required.', {
      platform: 'facebook',
      code: 'MISSING_CREDENTIALS',
      httpStatus: 400,
      isDisconnected: true
    });
  }

  const cleanedRawToken = String(access_token || '').replace(/\s+/g, '');
  const cleanPageId = external_account_id.trim();
  const effectiveToken = await resolveFacebookPageToken(cleanPageId, cleanedRawToken);
  const preservedUserToken = (effectiveToken && cleanedRawToken && effectiveToken !== cleanedRawToken)
    ? cleanedRawToken
    : null;

  const fields = 'id,name,fan_count,followers_count,link,picture{url},instagram_business_account{id,username,name,followers_count,media_count,profile_picture_url}';
  const url = `https://graph.facebook.com/${FB_GRAPH_VERSION}/${encodeURIComponent(cleanPageId)}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(effectiveToken)}`;

  const { ok, status, data } = await fetchJsonWithTimeout(url);
  if (!ok || data.error) {
    throw classifyMetaError('facebook', status, data);
  }

  // Verify the token can also read Page posts (catches User Tokens / missing pages_read_engagement early)
  const postsCheckUrl = `https://graph.facebook.com/${FB_GRAPH_VERSION}/${encodeURIComponent(data.id)}/posts?fields=id&limit=1&access_token=${encodeURIComponent(effectiveToken)}`;
  const postsCheck = await fetchJsonWithTimeout(postsCheckUrl);
  if (!postsCheck.ok || postsCheck.data?.error) {
    throw classifyMetaError('facebook', postsCheck.status, postsCheck.data);
  }

  return {
    external_account_id: data.id,
    resolved_access_token: effectiveToken,
    user_access_token: preservedUserToken,
    account_name: data.name || `Facebook Page ${data.id}`,
    account_url: data.link || `https://www.facebook.com/${data.id}`,
    profile_picture_url: data.picture?.data?.url || null,
    followers_count: Number(data.followers_count ?? data.fan_count ?? 0),
    likes_count: Number(data.fan_count ?? data.followers_count ?? 0),
    linked_instagram: data.instagram_business_account || null
  };
}

function isMetaInsightPermissionError(data) {
  const err = data?.error;
  if (!err) return false;
  const code = Number(err.code || 0);
  const msg = String(err.message || '');
  return (
    code === 10 ||
    code === 200 ||
    /instagram_manage_insights|read_insights|does not have permission|permission error/i.test(msg)
  );
}

async function fetchFacebookPostViews(postId, accessToken, targetVideoId = null) {
  let permissionError = null;

  // 1. If attachment has a video ID, try direct video object fields (`views`) first (fast & works on Reels/Videos)
  if (targetVideoId) {
    try {
      const vidUrl = `https://graph.facebook.com/${FB_GRAPH_VERSION}/${encodeURIComponent(targetVideoId)}?fields=views&access_token=${encodeURIComponent(accessToken)}`;
      const { ok, data } = await fetchJsonWithTimeout(vidUrl, {}, 6000);
      if (ok && typeof data?.views === 'number') {
        return { views: data.views, metricUsed: 'video.views', permissionError: null };
      }
      if (isMetaInsightPermissionError(data)) {
        permissionError = data.error.message;
      }
    } catch {
      // fall through to post insights
    }
  }

  // 2. Try post insights metrics
  const metricsToTry = ['post_video_views', 'post_media_view', 'post_impressions', 'post_impressions_unique'];
  for (const metric of metricsToTry) {
    try {
      const url = `https://graph.facebook.com/${FB_GRAPH_VERSION}/${encodeURIComponent(postId)}/insights?metric=${metric}&access_token=${encodeURIComponent(accessToken)}`;
      const { ok, data } = await fetchJsonWithTimeout(url, {}, 6000);
      if (ok && Array.isArray(data?.data) && data.data.length > 0) {
        const entry = data.data[0];
        const val = entry?.values?.[0]?.value ?? entry?.total_value?.value;
        if (typeof val === 'number') {
          return { views: val, metricUsed: metric, permissionError: null };
        }
      }
      if (isMetaInsightPermissionError(data)) {
        permissionError = data.error.message;
        break;
      }
    } catch {
      // Ignore individual post insight failures and fallback
    }
  }
  return { views: null, metricUsed: null, permissionError };
}

async function fetchFacebookPageVideosMap(pageId, accessToken, maxPages = 10) {
  const videoViewsById = new Map();
  const videoById = new Map();
  const videoObjects = [];
  const seenVideoIds = new Set();

  const edges = [
    {
      edge: 'videos',
      fieldOptions: [
        'id,views,title,description,created_time,permalink_url,picture,shares,reactions.summary(true).limit(0),likes.summary(true).limit(0),comments.summary(true).limit(0)',
        'id,views,title,description,created_time,permalink_url,picture,reactions.summary(true).limit(0),likes.summary(true).limit(0),comments.summary(true).limit(0)',
        'id,views,title,description,created_time,permalink_url,picture,likes.summary(true).limit(0),comments.summary(true).limit(0)'
      ]
    },
    {
      edge: 'video_reels',
      fieldOptions: [
        'id,views,description,created_time,permalink_url,picture,shares,reactions.summary(true).limit(0),likes.summary(true).limit(0),comments.summary(true).limit(0)',
        'id,views,description,created_time,permalink_url,picture,reactions.summary(true).limit(0),likes.summary(true).limit(0),comments.summary(true).limit(0)',
        'id,views,description,created_time,permalink_url,picture,likes.summary(true).limit(0),comments.summary(true).limit(0)'
      ]
    }
  ];

  for (const { edge, fieldOptions } of edges) {
    try {
      let optIdx = 0;
      let nextUrl = `https://graph.facebook.com/${FB_GRAPH_VERSION}/${encodeURIComponent(pageId)}/${edge}?fields=${encodeURIComponent(fieldOptions[optIdx])}&limit=50&access_token=${encodeURIComponent(accessToken)}`;
      let pages = 0;
      while (nextUrl && pages < maxPages) {
        let { ok, data } = await fetchJsonWithTimeout(nextUrl, {}, 10000);
        while ((!ok || data?.error) && optIdx < fieldOptions.length - 1 && pages === 0) {
          optIdx++;
          const fallbackUrl = `https://graph.facebook.com/${FB_GRAPH_VERSION}/${encodeURIComponent(pageId)}/${edge}?fields=${encodeURIComponent(fieldOptions[optIdx])}&limit=50&access_token=${encodeURIComponent(accessToken)}`;
          ({ ok, data } = await fetchJsonWithTimeout(fallbackUrl, {}, 10000));
        }
        if (!ok || data?.error || !Array.isArray(data?.data)) break;
        for (const v of data.data) {
          if (v.id) {
            const vidKey = String(v.id);
            const viewsVal = Number(v.views || 0);
            const prevViews = videoViewsById.get(vidKey) || 0;
            videoViewsById.set(vidKey, Math.max(prevViews, viewsVal));
            const existingVid = videoById.get(vidKey);
            if (!existingVid) {
              videoById.set(vidKey, edge === 'video_reels' ? { ...v, _isReel: true } : v);
            } else if (edge === 'video_reels') {
              videoById.set(vidKey, { ...existingVid, ...v, _isReel: true });
            }
            if (!seenVideoIds.has(vidKey)) {
              seenVideoIds.add(vidKey);
              videoObjects.push(edge === 'video_reels' ? { ...v, _isReel: true } : v);
            }
          }
        }
        nextUrl = data.paging?.next || null;
        pages++;
      }
    } catch {
      // Optional endpoint; fallback cleanly
    }
  }
  return { videoViewsById, videoById, videoObjects };
}

async function fetchFacebookVideoPostEngagement(pageId, vid, accessToken) {
  const candidatePostId = vid.post_id ? String(vid.post_id) : `${pageId}_${vid.id}`;
  const postFields = 'id,message,permalink_url,shares,comments.summary(true).limit(0),reactions.summary(true).limit(0),likes.summary(true).limit(0)';
  // Video nodes on Meta Graph API do NOT expose `shares` as a node field — keep `shares` on Post & video_insights only
  const videoFields = 'id,post_id,title,description,permalink_url,comments.summary(true).limit(0),reactions.summary(true).limit(0),likes.summary(true).limit(0)';

  const out = {
    postId: null,
    reactions: 0,
    likes: 0,
    comments: 0,
    shares: 0,
    message: null,
    permalinkUrl: null
  };
  let foundAny = false;

  const vidStr = String(vid.id);
  const queries = [
    { url: `https://graph.facebook.com/${FB_GRAPH_VERSION}/${encodeURIComponent(candidatePostId)}?fields=${encodeURIComponent(postFields)}&access_token=${encodeURIComponent(accessToken)}`, kind: 'post' },
    { url: `https://graph.facebook.com/${FB_GRAPH_VERSION}/${encodeURIComponent(vidStr)}?fields=${encodeURIComponent(videoFields)}&access_token=${encodeURIComponent(accessToken)}`, kind: 'video' },
    { url: `https://graph.facebook.com/${FB_GRAPH_VERSION}/${encodeURIComponent(vidStr)}/video_insights?metric=total_video_reactions_by_type_total&access_token=${encodeURIComponent(accessToken)}`, kind: 'vi_reactions' },
    { url: `https://graph.facebook.com/${FB_GRAPH_VERSION}/${encodeURIComponent(vidStr)}/video_insights?metric=total_video_stories_by_action_type&access_token=${encodeURIComponent(accessToken)}`, kind: 'vi_stories' },
    { url: `https://graph.facebook.com/${FB_GRAPH_VERSION}/${encodeURIComponent(vidStr)}/video_insights?metric=shares&access_token=${encodeURIComponent(accessToken)}`, kind: 'vi_shares' }
  ];

  const results = await Promise.all(queries.map(async (q) => {
    try {
      const { ok, data } = await fetchJsonWithTimeout(q.url, {}, 7000);
      return (ok && data && !data.error) ? { kind: q.kind, data } : null;
    } catch {
      return null;
    }
  }));

  let discoveredPostId = null;
  for (const res of results) {
    if (!res) continue;
    foundAny = true;
    const d = res.data;
    if (res.kind === 'post') {
      if (d.id) out.postId = String(d.id);
      out.reactions = Math.max(out.reactions, Number(d.reactions?.summary?.total_count || 0));
      out.likes = Math.max(out.likes, Number(d.likes?.summary?.total_count || 0));
      out.comments = Math.max(out.comments, Number(d.comments?.summary?.total_count || 0));
      out.shares = Math.max(out.shares, Number(d.shares?.count || 0));
      out.message = out.message || d.message || null;
      out.permalinkUrl = out.permalinkUrl || d.permalink_url || null;
    } else if (res.kind === 'video') {
      if (d.post_id && String(d.post_id) !== candidatePostId) {
        discoveredPostId = String(d.post_id);
      }
      out.reactions = Math.max(out.reactions, Number(d.reactions?.summary?.total_count || 0));
      out.likes = Math.max(out.likes, Number(d.likes?.summary?.total_count || 0));
      out.comments = Math.max(out.comments, Number(d.comments?.summary?.total_count || 0));
      out.message = out.message || d.description || d.title || null;
      out.permalinkUrl = out.permalinkUrl || d.permalink_url || null;
    } else if (res.kind === 'vi_reactions' && Array.isArray(d.data)) {
      const val = d.data[0]?.values?.[0]?.value;
      if (val && typeof val === 'object') {
        const sum = Object.values(val).reduce((acc, n) => acc + Number(n || 0), 0);
        out.reactions = Math.max(out.reactions, sum);
      }
    } else if (res.kind === 'vi_stories' && Array.isArray(d.data)) {
      const val = d.data[0]?.values?.[0]?.value;
      if (val && typeof val === 'object') {
        out.shares = Math.max(out.shares, Number(val.share || 0));
        out.comments = Math.max(out.comments, Number(val.comment || 0));
        out.likes = Math.max(out.likes, Number(val.like || 0));
      }
    } else if (res.kind === 'vi_shares' && Array.isArray(d.data)) {
      const val = d.data[0]?.values?.[0]?.value ?? d.data[0]?.total_value?.value;
      if (typeof val === 'number') {
        out.shares = Math.max(out.shares, val);
      }
    }
  }

  // If the Video node exposed a different backing post_id, fetch shares/reactions from that Post node too
  if (discoveredPostId) {
    try {
      const pUrl = `https://graph.facebook.com/${FB_GRAPH_VERSION}/${encodeURIComponent(discoveredPostId)}?fields=${encodeURIComponent(postFields)}&access_token=${encodeURIComponent(accessToken)}`;
      const { ok, data } = await fetchJsonWithTimeout(pUrl, {}, 6000);
      if (ok && data && !data.error) {
        foundAny = true;
        out.postId = String(data.id || discoveredPostId);
        out.reactions = Math.max(out.reactions, Number(data.reactions?.summary?.total_count || 0));
        out.likes = Math.max(out.likes, Number(data.likes?.summary?.total_count || 0));
        out.comments = Math.max(out.comments, Number(data.comments?.summary?.total_count || 0));
        out.shares = Math.max(out.shares, Number(data.shares?.count || 0));
      }
    } catch {
      // ignore fallback failure
    }
  }

  return foundAny ? out : null;
}

async function fetchFacebookPageLevelViews(pageId, accessToken) {
  for (const metric of ['page_media_view', 'page_views_total', 'page_impressions']) {
    try {
      const url = `https://graph.facebook.com/${FB_GRAPH_VERSION}/${encodeURIComponent(pageId)}/insights?metric=${metric}&period=days_28&access_token=${encodeURIComponent(accessToken)}`;
      const { ok, data } = await fetchJsonWithTimeout(url, {}, 6000);
      if (ok && Array.isArray(data?.data) && data.data.length > 0) {
        const values = data.data[0]?.values || [];
        const latest = values[values.length - 1]?.value;
        if (typeof latest === 'number' && latest > 0) return latest;
      }
    } catch {
      // ignore
    }
  }
  return 0;
}

// ─────────────────────────────────────────────────────────────────────────────
// Meta Marketing API (Boosted Posts & Ads Manager Insights)
// ─────────────────────────────────────────────────────────────────────────────

function sumMetaActionValues(actionList, actionType) {
  if (!Array.isArray(actionList)) return 0;
  let total = 0;
  for (const entry of actionList) {
    if (entry?.action_type === actionType) {
      total += Number(entry.value || 0);
    }
  }
  return total;
}

function parseMetaAdInsight(insight) {
  if (!insight) {
    return {
      paidLikes: 0,
      paidComments: 0,
      paidShares: 0,
      paidSaves: 0,
      paidViews: 0,
      paidImpressions: 0,
      paidReach: 0,
      adSpend: 0
    };
  }

  const actions = Array.isArray(insight.actions) ? insight.actions : [];
  const playActions = Array.isArray(insight.video_play_actions) ? insight.video_play_actions : [];

  // post_reaction covers Like/Love/Care/Wow/Haha/Sad/Angry on the ad; never use `like` (Page Likes).
  const paidLikes = Math.round(sumMetaActionValues(actions, 'post_reaction'));
  const paidComments = Math.round(sumMetaActionValues(actions, 'comment'));
  // `post` is Meta Ads API action_type for Post Shares.
  const paidShares = Math.round(sumMetaActionValues(actions, 'post'));
  const paidSaves = Math.round(sumMetaActionValues(actions, 'onsite_conversion.post_save'));

  const paidImpressions = Math.round(Number(insight.impressions || 0));
  const paidReach = Math.round(Number(insight.reach || 0));
  const adSpend = Number(Number(insight.spend || 0).toFixed(2));

  const videoPlayViews = Math.round(sumMetaActionValues(playActions, 'video_view'));
  const threeSecVideoViews = Math.round(sumMetaActionValues(actions, 'video_view'));
  const resolvedVideoViews = Math.max(videoPlayViews, threeSecVideoViews);
  const paidViews = resolvedVideoViews > 0 ? resolvedVideoViews : paidImpressions;

  return {
    paidLikes,
    paidComments,
    paidShares,
    paidSaves,
    paidViews,
    paidImpressions,
    paidReach,
    adSpend
  };
}

function reconcileOrganicAndPaid(organicVal, apiTotalVal, paidVal) {
  const organic = Math.max(0, Number(organicVal || 0));
  const paid = Math.max(0, Number(paidVal || 0));
  if (typeof apiTotalVal === 'number' && Number.isFinite(apiTotalVal)) {
    // Use Meta's combined total_* when strictly above organic; add paid manually if total_* omitted Ads Manager metrics.
    if (apiTotalVal > organic) {
      return Math.max(apiTotalVal, organic, paid);
    }
    return paid > 0 ? organic + paid : Math.max(apiTotalVal, organic);
  }
  return organic + paid;
}

function addBoostMetricsToBucket(map, key, adId, metrics, creativeInfo) {
  if (!key) return;
  let bucket = map.get(key);
  if (!bucket) {
    bucket = {
      paidLikes: 0,
      paidComments: 0,
      paidShares: 0,
      paidSaves: 0,
      paidViews: 0,
      paidImpressions: 0,
      paidReach: 0,
      adSpend: 0,
      adIds: [],
      adNames: [],
      creative: creativeInfo
    };
    map.set(key, bucket);
  }
  if (bucket.adIds.includes(adId)) return;

  bucket.adIds.push(adId);
  if (creativeInfo.adName && bucket.adNames.length < 5) {
    bucket.adNames.push(creativeInfo.adName);
  }
  bucket.paidLikes += metrics.paidLikes;
  bucket.paidComments += metrics.paidComments;
  bucket.paidShares += metrics.paidShares;
  bucket.paidSaves += metrics.paidSaves;
  bucket.paidViews += metrics.paidViews;
  bucket.paidImpressions += metrics.paidImpressions;
  bucket.paidReach += metrics.paidReach;
  bucket.adSpend = Number((bucket.adSpend + metrics.adSpend).toFixed(2));
  if (!bucket.creative?.thumbnailUrl && creativeInfo.thumbnailUrl) {
    bucket.creative.thumbnailUrl = creativeInfo.thumbnailUrl;
  }
  if (!bucket.creative?.body && creativeInfo.body) {
    bucket.creative.body = creativeInfo.body;
  }
  if (!bucket.creative?.title && creativeInfo.title) {
    bucket.creative.title = creativeInfo.title;
  }
}

async function gatherCompanyMetaTokens(companyId, primaryAccount = null) {
  const tokenSet = [];
  const adAccountIds = new Set();

  const pushToken = (tok) => {
    const cleaned = String(tok || '').replace(/\s+/g, '');
    if (cleaned && !tokenSet.includes(cleaned)) tokenSet.push(cleaned);
  };
  const collectAdAccountIds = (meta) => {
    if (!meta) return;
    if (meta.ad_account_id) adAccountIds.add(String(meta.ad_account_id).trim());
    if (Array.isArray(meta.ad_account_ids)) {
      for (const id of meta.ad_account_ids) {
        if (id) adAccountIds.add(String(id).trim());
      }
    }
  };

  if (primaryAccount) {
    pushToken(primaryAccount.metadata?.user_access_token);
    collectAdAccountIds(primaryAccount.metadata);
  }

  const companyAccounts = await SocialAccount.findAll({
    where: {
      company_id: companyId,
      is_active: true,
      platform: { [Op.in]: ['facebook', 'instagram'] }
    }
  });

  // Prioritize explicit user tokens & IG tokens (User tokens) over FB Page tokens
  for (const acc of companyAccounts) {
    pushToken(acc.metadata?.user_access_token);
    collectAdAccountIds(acc.metadata);
  }
  for (const acc of companyAccounts) {
    if (acc.platform === 'instagram') pushToken(acc.access_token);
  }

  const company = await Company.findByPk(companyId, { attributes: ['id', 'facebook_access_token'] });
  if (company?.facebook_access_token) {
    pushToken(company.facebook_access_token);
  }

  for (const acc of companyAccounts) {
    if (acc.platform === 'facebook') pushToken(acc.access_token);
  }

  return {
    tokens: tokenSet,
    explicitAdAccountIds: Array.from(adAccountIds),
    companyAccounts
  };
}

async function fetchMetaBoostedAdsMap({ tokens = [], targetPageIds = [], targetIgUserIds = [], explicitAdAccountIds = [], fullHistory = false } = {}) {
  const byFbStoryId = new Map();
  const byFbVideoId = new Map();
  const byIgMediaId = new Map();
  const byIgShortcode = new Map();
  const warning = { message: null };

  const cleanTokens = tokens.map(t => String(t || '').replace(/\s+/g, '')).filter(Boolean);
  if (cleanTokens.length === 0) {
    return { byFbStoryId, byFbVideoId, byIgMediaId, byIgShortcode, adAccountsScanned: 0, adsMatched: 0, warning: null };
  }

  const pageIdSet = new Set(Array.from(targetPageIds).filter(Boolean).map(String));
  const igUserIdSet = new Set(Array.from(targetIgUserIds).filter(Boolean).map(String));
  const adAccountTokenMap = new Map();
  let workingUserToken = null;

  for (const tok of cleanTokens) {
    try {
      const url = `https://graph.facebook.com/${FB_GRAPH_VERSION}/me/adaccounts?fields=id,name,account_status&limit=50&access_token=${encodeURIComponent(tok)}`;
      const { ok, data } = await fetchJsonWithTimeout(url, {}, 8000);
      if (ok && Array.isArray(data?.data)) {
        if (!workingUserToken) workingUserToken = tok;
        for (const adAcc of data.data) {
          if (adAcc?.id && !adAccountTokenMap.has(String(adAcc.id))) {
            adAccountTokenMap.set(String(adAcc.id), { id: String(adAcc.id), name: adAcc.name || adAcc.id, token: tok });
          }
        }
        if (adAccountTokenMap.size > 0) break;
      } else if (data?.error?.code === 200 || data?.error?.code === 10 || data?.error?.code === 100) {
        if (!warning.message) {
          warning.message = data.error.code === 100
            ? 'Boosted Ad Insights unavailable: connected token is a Page-only token. Update/Reconnect Facebook or Instagram with a User/System Token containing ads_read to include Boosted Post metrics.'
            : data.error.message;
        }
      }
    } catch {
      // Try next candidate token (e.g., if previous was a Page Access Token)
    }
  }

  if (workingUserToken && explicitAdAccountIds.length > 0) {
    for (const rawId of explicitAdAccountIds) {
      const normalized = String(rawId).startsWith('act_') ? String(rawId) : `act_${rawId}`;
      if (!adAccountTokenMap.has(normalized)) {
        adAccountTokenMap.set(normalized, { id: normalized, name: normalized, token: workingUserToken });
      }
    }
  }

  if (adAccountTokenMap.size === 0) {
    return { byFbStoryId, byIgMediaId, byIgShortcode, adAccountsScanned: 0, adsMatched: 0, warning: warning.message };
  }

  const adAccounts = Array.from(adAccountTokenMap.values()).slice(0, 15);
  const maxPagesPerAdAcc = fullHistory ? 10 : 6;
  const creativeFields = 'id,name,status,effective_status,created_time,creative{effective_object_story_id,effective_instagram_media_id,effective_instagram_story_id,instagram_permalink_url,object_story_spec,thumbnail_url,image_url,body,title}';

  const seenAdIds = new Set();
  let adsMatched = 0;

  // Scan ad accounts in small batches of 3 to avoid saturating Graph API rate limits
  for (let idx = 0; idx < adAccounts.length; idx += 3) {
    const chunk = adAccounts.slice(idx, idx + 3);
    await Promise.all(chunk.map(async (adAcc) => {
      // 1. Fetch ad insights segmented by publisher_platform (facebook vs instagram) so cross-placement ads never bleed across platforms
      const platformInsightsByAd = new Map();
      let hasPlatformBreakdown = false;
      try {
        let insUrl = `https://graph.facebook.com/${FB_GRAPH_VERSION}/${encodeURIComponent(adAcc.id)}/insights?level=ad&fields=${encodeURIComponent('ad_id,impressions,reach,spend,actions,video_play_actions')}&breakdowns=publisher_platform&date_preset=maximum&limit=500&access_token=${encodeURIComponent(adAcc.token)}`;
        let insPages = 0;
        while (insUrl && insPages < maxPagesPerAdAcc) {
          const { ok, data } = await fetchJsonWithTimeout(insUrl, {}, 20000);
          if (!ok || data?.error || !Array.isArray(data?.data)) break;
          hasPlatformBreakdown = true;
          for (const row of data.data) {
            const adId = row?.ad_id ? String(row.ad_id) : null;
            if (!adId) continue;
            const plat = String(row.publisher_platform || 'all').toLowerCase();
            const parsedRow = parseMetaAdInsight(row);
            let entry = platformInsightsByAd.get(adId);
            if (!entry) {
              entry = { byPlatform: {} };
              platformInsightsByAd.set(adId, entry);
            }
            const existingPlat = entry.byPlatform[plat];
            if (!existingPlat) {
              entry.byPlatform[plat] = parsedRow;
            } else {
              existingPlat.paidLikes += parsedRow.paidLikes;
              existingPlat.paidComments += parsedRow.paidComments;
              existingPlat.paidShares += parsedRow.paidShares;
              existingPlat.paidSaves += parsedRow.paidSaves;
              existingPlat.paidViews += parsedRow.paidViews;
              existingPlat.paidImpressions += parsedRow.paidImpressions;
              existingPlat.paidReach += parsedRow.paidReach;
              existingPlat.adSpend = Number((existingPlat.adSpend + parsedRow.adSpend).toFixed(2));
            }
          }
          insUrl = data.paging?.next || null;
          insPages++;
        }
      } catch {
        // Fallback below to nested ad insights if breakdown call fails
      }

      // 2. Fetch ad creatives (include nested insights only if breakdown call yielded nothing)
      const fields = hasPlatformBreakdown
        ? creativeFields
        : `${creativeFields},insights.date_preset(maximum){impressions,reach,spend,actions,video_play_actions}`;
      let nextUrl = `https://graph.facebook.com/${FB_GRAPH_VERSION}/${encodeURIComponent(adAcc.id)}/ads?fields=${encodeURIComponent(fields)}&limit=100&access_token=${encodeURIComponent(adAcc.token)}`;
      let pageNum = 0;

      const hasAnyDelivery = (m) => Boolean(m && (m.paidImpressions > 0 || m.adSpend > 0 || m.paidLikes > 0 || m.paidComments > 0 || m.paidShares > 0));

      while (nextUrl && pageNum < maxPagesPerAdAcc) {
        try {
          const { ok, data } = await fetchJsonWithTimeout(nextUrl, {}, 20000);
          if (!ok || data?.error || !Array.isArray(data?.data)) break;

          for (const ad of data.data) {
            const adId = String(ad.id || '');
            if (!adId || seenAdIds.has(adId)) continue;

            let fbMetrics = null;
            let igMetrics = null;
            if (hasPlatformBreakdown) {
              const entry = platformInsightsByAd.get(adId);
              if (!entry) continue;
              fbMetrics = entry.byPlatform.facebook || null;
              igMetrics = entry.byPlatform.instagram || null;
              if (!hasAnyDelivery(fbMetrics) && !hasAnyDelivery(igMetrics)) continue;
            } else {
              const insight = Array.isArray(ad.insights?.data) ? ad.insights.data[0] : null;
              const parsed = parseMetaAdInsight(insight);
              if (!hasAnyDelivery(parsed)) continue;
              fbMetrics = parsed;
              igMetrics = parsed;
            }

            const creative = ad.creative || {};
            const spec = creative.object_story_spec || {};
            const storyId = creative.effective_object_story_id ? String(creative.effective_object_story_id) : null;
            const storyPageId = storyId && storyId.includes('_')
              ? storyId.split('_')[0]
              : (spec.page_id ? String(spec.page_id) : null);
            const fbVideoId = spec.video_data?.video_id ? String(spec.video_data.video_id) : null;

            const igMediaId = creative.effective_instagram_media_id
              ? String(creative.effective_instagram_media_id)
              : (creative.effective_instagram_story_id ? String(creative.effective_instagram_story_id) : null);
            const igPermalink = creative.instagram_permalink_url ? String(creative.instagram_permalink_url) : null;
            const igCodeKey = igPermalink ? normalizeSocialUrlMatchKey('instagram', igPermalink) : null;
            const specIgUserId = spec.instagram_user_id ? String(spec.instagram_user_id) : null;

            const fbMatchesTenant = Boolean(storyId) && (pageIdSet.size === 0 || (storyPageId && pageIdSet.has(storyPageId)));
            const igMatchesTenantBySpec = (specIgUserId && igUserIdSet.has(specIgUserId)) || (storyPageId && pageIdSet.has(storyPageId));
            // For published IG media ads without object_story_spec page/ig filter, only expose via unique mediaId/shortcode lookup
            const igHasIdentity = Boolean(igMediaId || igCodeKey || igMatchesTenantBySpec);

            if (!fbMatchesTenant && !igHasIdentity) continue;

            seenAdIds.add(adId);
            adsMatched++;

            const primaryMetrics = igMetrics || fbMetrics;
            const creativeInfo = {
              adId,
              adName: ad.name || null,
              adAccountId: adAcc.id,
              storyId,
              storyPageId,
              igMediaId,
              igPermalink,
              igCodeKey,
              specIgUserId,
              igBelongsToTenantDarkPool: Boolean(igMatchesTenantBySpec),
              createdTime: ad.created_time || null,
              title: creative.title || spec.video_data?.title || spec.link_data?.name || null,
              body: creative.body || spec.video_data?.message || spec.link_data?.message || spec.photo_data?.caption || null,
              thumbnailUrl: creative.thumbnail_url || creative.image_url || spec.video_data?.image_url || spec.link_data?.picture || null,
              isVideo: Boolean(spec.video_data || (creative.effective_instagram_media_id && primaryMetrics && primaryMetrics.paidViews > 0 && primaryMetrics.paidViews !== primaryMetrics.paidImpressions))
            };

            if (fbMatchesTenant && hasAnyDelivery(fbMetrics)) {
              addBoostMetricsToBucket(byFbStoryId, storyId, adId, fbMetrics, creativeInfo);
              if (fbVideoId) {
                addBoostMetricsToBucket(byFbVideoId, fbVideoId, adId, fbMetrics, creativeInfo);
              }
            }
            if (igMediaId && hasAnyDelivery(igMetrics)) {
              addBoostMetricsToBucket(byIgMediaId, igMediaId, adId, igMetrics, creativeInfo);
            }
            if (igCodeKey && hasAnyDelivery(igMetrics)) {
              addBoostMetricsToBucket(byIgShortcode, igCodeKey, adId, igMetrics, creativeInfo);
            }
          }

          nextUrl = data.paging?.next || null;
          pageNum++;
        } catch {
          break;
        }
      }
    }));
  }

  return {
    byFbStoryId,
    byFbVideoId,
    byIgMediaId,
    byIgShortcode,
    adAccountsScanned: adAccounts.length,
    adsMatched,
    warning: warning.message
  };
}

async function syncFacebookAccount(account, { fullHistory = false, boostedAdsMap = null } = {}) {
  const rawToken = (account.access_token || '').replace(/\s+/g, '');
  const pageId = (account.external_account_id || '').trim();

  const profile = await testFacebookConnection({ external_account_id: pageId, access_token: rawToken });
  const token = profile.resolved_access_token || rawToken;

  let activeBoostMap = boostedAdsMap;
  if (!activeBoostMap) {
    const { tokens, explicitAdAccountIds, companyAccounts } = await gatherCompanyMetaTokens(account.company_id, account);
    if (profile.user_access_token && !tokens.includes(profile.user_access_token)) {
      tokens.unshift(profile.user_access_token);
    }
    const targetIgIds = [];
    if (profile.linked_instagram?.id) targetIgIds.push(String(profile.linked_instagram.id));
    for (const acc of companyAccounts) {
      if (acc.platform === 'instagram' && acc.external_account_id) targetIgIds.push(String(acc.external_account_id));
    }
    activeBoostMap = await fetchMetaBoostedAdsMap({
      tokens,
      targetPageIds: [pageId],
      targetIgUserIds: targetIgIds,
      explicitAdAccountIds,
      fullHistory
    });
  }

  const maxPages = (!account.last_synced_at || fullHistory) ? 100 : 6;
  let posts = [];
  const postFields = 'id,message,created_time,permalink_url,full_picture,shares,comments.summary(true).limit(0),reactions.summary(true).limit(0),likes.summary(true).limit(0),attachments{media_type,type,url,target{id}}';
  let nextUrl = `https://graph.facebook.com/${FB_GRAPH_VERSION}/${encodeURIComponent(pageId)}/posts?fields=${encodeURIComponent(postFields)}&limit=35&access_token=${encodeURIComponent(token)}`;
  let pagesFetched = 0;

  while (nextUrl && pagesFetched < maxPages) {
    const { ok, status, data } = await fetchJsonWithRetry(nextUrl, {}, 30000, 1);
    if (!ok || data.error) {
      throw classifyMetaError('facebook', status, data);
    }
    if (Array.isArray(data.data)) {
      posts = posts.concat(data.data);
    }
    nextUrl = data.paging?.next || null;
    pagesFetched++;
  }

  // Fetch bulk video views from /{pageId}/videos & /{pageId}/video_reels (covers videos & reels fast)
  const { videoViewsById, videoById, videoObjects } = await fetchFacebookPageVideosMap(pageId, token, (!account.last_synced_at || fullHistory) ? 20 : 10);

  const now = new Date();
  let totalPostViews = 0;
  let totalPostLikes = 0;
  let syncedCount = 0;
  let fbInsightWarning = null;
  let fbInsightPermissionAbort = false;
  const seenTargetVideoIds = new Set();
  const seenFbStoryIds = new Set();

  // Pre-collect video posts that need per-post /video insights or Reel shares/reactions lookup
  const fbViewsCache = new Map();
  const fbNeedLookup = [];
  const fbNeedVideoNodeFallback = [];
  for (const post of posts) {
    const attachment = post.attachments?.data?.[0] || {};
    const mediaTypeRaw = (attachment.media_type || attachment.type || 'post').toLowerCase();
    const targetId = attachment.target?.id ? String(attachment.target.id) : null;
    const isVideo = mediaTypeRaw.includes('video') || mediaTypeRaw.includes('reel') || (targetId && videoViewsById.has(targetId));
    if (!(targetId && videoViewsById.has(targetId)) && isVideo) {
      fbNeedLookup.push({ postId: String(post.id), targetId });
    }
    const matchedVid = targetId ? videoById.get(targetId) : null;
    if (
      isVideo &&
      targetId &&
      fbNeedVideoNodeFallback.length < 50 &&
      !Number(post.shares?.count || 0) &&
      !Number(matchedVid?.shares?.count || 0)
    ) {
      fbNeedVideoNodeFallback.push({ postId: String(post.id), targetId });
    }
  }

  const fbVideoNodeCache = new Map();
  for (let i = 0; i < fbNeedVideoNodeFallback.length; i += 8) {
    const chunk = fbNeedVideoNodeFallback.slice(i, i + 8);
    const enriched = await Promise.all(
      chunk.map(async (entry) => ({
        postId: entry.postId,
        res: await fetchFacebookVideoPostEngagement(pageId, { id: entry.targetId }, token)
      }))
    );
    for (const { postId, res } of enriched) {
      if (res) fbVideoNodeCache.set(postId, res);
    }
  }

  for (let i = 0; i < fbNeedLookup.length; i += 8) {
    if (fbInsightPermissionAbort) break;
    const chunk = fbNeedLookup.slice(i, i + 8);
    const results = await Promise.all(
      chunk.map(async (entry) => {
        const res = await fetchFacebookPostViews(entry.postId, token, entry.targetId);
        return { postId: entry.postId, res };
      })
    );
    for (const { postId, res } of results) {
      fbViewsCache.set(postId, res);
      if (res.permissionError && !fbInsightWarning) {
        fbInsightWarning = `Facebook Insights permission missing (read_insights required to read video/post views): ${res.permissionError}`;
        fbInsightPermissionAbort = true;
      }
    }
  }

  for (const post of posts) {
    const publishedAt = new Date(post.created_time);
    const reportMonth = formatMonthKey(publishedAt);
    if (!reportMonth) continue;

    const attachment = post.attachments?.data?.[0] || {};
    const mediaTypeRaw = (attachment.media_type || attachment.type || 'post').toLowerCase();
    const targetId = attachment.target?.id ? String(attachment.target.id) : null;
    if (targetId) seenTargetVideoIds.add(targetId);

    const storyKey = String(post.id);
    seenFbStoryIds.add(storyKey);
    if (targetId) seenFbStoryIds.add(`${pageId}_${targetId}`);

    const boost = activeBoostMap?.byFbStoryId?.get(storyKey)
      || (targetId ? activeBoostMap?.byFbStoryId?.get(`${pageId}_${targetId}`) : null)
      || (targetId ? activeBoostMap?.byFbVideoId?.get(targetId) : null)
      || null;
    if (boost?.creative?.storyId) {
      seenFbStoryIds.add(String(boost.creative.storyId));
    }

    const isVideo = mediaTypeRaw.includes('video') || mediaTypeRaw.includes('reel') || (targetId && videoViewsById.has(targetId));

    let organicViews = 0;
    const isBanner = !isVideo;

    if (targetId && videoViewsById.has(targetId)) {
      organicViews = videoViewsById.get(targetId) || 0;
    } else if (isVideo) {
      const insight = fbViewsCache.get(String(post.id));
      if (insight && insight.views !== null) {
        organicViews = insight.views;
      }
    }

    const matchedVideo = targetId ? videoById.get(targetId) : null;
    const fallbackVideoNode = fbVideoNodeCache.get(String(post.id)) || null;
    const postReactions = Number(post.reactions?.summary?.total_count || 0);
    const postLikes = Number(post.likes?.summary?.total_count || 0);
    const videoReactions = Number(matchedVideo?.reactions?.summary?.total_count || 0);
    const videoLikes = Number(matchedVideo?.likes?.summary?.total_count || 0);
    const organicLikes = Math.max(
      postReactions,
      postLikes,
      videoReactions,
      videoLikes,
      Number(fallbackVideoNode?.reactions || 0),
      Number(fallbackVideoNode?.likes || 0)
    );

    const postComments = Number(post.comments?.summary?.total_count || 0);
    const videoComments = Number(matchedVideo?.comments?.summary?.total_count || 0);
    const organicComments = Math.max(postComments, videoComments, Number(fallbackVideoNode?.comments || 0));
    const videoShares = Number(matchedVideo?.shares?.count || 0);
    const organicShares = Math.max(Number(post.shares?.count || 0), videoShares, Number(fallbackVideoNode?.shares || 0));

    // On published Page posts, Graph API counts already include boost interactions on the shared story;
    // take Math.max with Ads API insights to avoid double-counting while catching any higher paid counts.
    const paidLikes = boost?.paidLikes || 0;
    const paidComments = boost?.paidComments || 0;
    const paidShares = boost?.paidShares || 0;
    const paidViews = boost?.paidViews || 0;

    const likesCount = Math.max(organicLikes, paidLikes);
    const commentsCount = Math.max(organicComments, paidComments);
    const sharesCount = Math.max(organicShares, paidShares);
    const viewsCount = Math.max(organicViews, paidViews);

    const resolvedText = post.message || matchedVideo?.title || matchedVideo?.description || boost?.creative?.body || boost?.creative?.title || '';
    const resolvedThumb = post.full_picture || matchedVideo?.picture || boost?.creative?.thumbnailUrl || null;

    totalPostViews += viewsCount;
    totalPostLikes += likesCount;

    await upsertSocialPost({
      company_id: account.company_id,
      social_account_id: account.id,
      platform: 'facebook',
      external_post_id: String(post.id),
      post_url: post.permalink_url || matchedVideo?.permalink_url || `https://www.facebook.com/${post.id}`,
      title: resolvedText ? resolvedText.slice(0, 140) : 'Facebook Post',
      caption: resolvedText || null,
      media_type: isVideo ? (mediaTypeRaw.includes('reel') || matchedVideo?._isReel ? 'reel' : 'video') : (mediaTypeRaw === 'photo' ? 'banner' : mediaTypeRaw),
      thumbnail_url: resolvedThumb,
      published_at: publishedAt,
      report_month: reportMonth,
      likes_count: likesCount,
      views_count: viewsCount,
      comments_count: commentsCount,
      shares_count: sharesCount,
      is_banner: isBanner && viewsCount === 0,
      raw_metrics: {
        likesCount,
        organicLikes,
        paidLikes,
        postReactions,
        postLikes,
        videoReactions,
        videoLikes,
        commentsCount,
        organicComments,
        paidComments,
        sharesCount,
        organicShares,
        paidShares,
        viewsCount,
        organicViews,
        paidViews,
        paidImpressions: boost?.paidImpressions || 0,
        adSpend: boost?.adSpend || 0,
        isBoosted: Boolean(boost),
        mediaTypeRaw,
        targetId
      },
      last_synced_at: now
    });
    syncedCount++;
  }

  // Enrich standalone Facebook Videos/Reels with their backing Page Post reactions, comments & shares
  const standaloneVideos = videoObjects.filter((vid) => !seenTargetVideoIds.has(String(vid.id)));
  const standaloneEngagementMap = new Map();
  for (let i = 0; i < standaloneVideos.length; i += 8) {
    const chunk = standaloneVideos.slice(i, i + 8);
    const enriched = await Promise.all(
      chunk.map(async (vid) => {
        const res = await fetchFacebookVideoPostEngagement(pageId, vid, token);
        return { vidId: String(vid.id), res };
      })
    );
    for (const { vidId, res } of enriched) {
      if (res) standaloneEngagementMap.set(vidId, res);
    }
  }

  // Upsert any standalone Facebook Videos/Reels not returned in /{pageId}/posts
  for (const vid of standaloneVideos) {
    const publishedAt = new Date(vid.created_time);
    const reportMonth = formatMonthKey(publishedAt);
    if (!reportMonth) continue;

    const vidKey = String(vid.id);
    const vidStoryKey = `${pageId}_${vidKey}`;
    const postNode = standaloneEngagementMap.get(vidKey) || null;
    seenFbStoryIds.add(vidStoryKey);
    if (postNode?.postId) seenFbStoryIds.add(postNode.postId);

    const boost = (postNode?.postId ? activeBoostMap?.byFbStoryId?.get(postNode.postId) : null)
      || activeBoostMap?.byFbStoryId?.get(vidStoryKey)
      || activeBoostMap?.byFbVideoId?.get(vidKey)
      || null;
    if (boost?.creative?.storyId) seenFbStoryIds.add(String(boost.creative.storyId));

    const organicViews = Number(vid.views || 0);
    const organicLikes = Math.max(
      Number(vid.reactions?.summary?.total_count || 0),
      Number(vid.likes?.summary?.total_count || 0),
      Number(postNode?.reactions || 0),
      Number(postNode?.likes || 0)
    );
    const organicComments = Math.max(
      Number(vid.comments?.summary?.total_count || 0),
      Number(postNode?.comments || 0)
    );
    const organicShares = Number(postNode?.shares || 0);

    const paidLikes = boost?.paidLikes || 0;
    const paidComments = boost?.paidComments || 0;
    const paidShares = boost?.paidShares || 0;
    const paidViews = boost?.paidViews || 0;

    const viewsCount = Math.max(organicViews, paidViews);
    const likesCount = Math.max(organicLikes, paidLikes);
    const commentsCount = Math.max(organicComments, paidComments);
    const sharesCount = Math.max(organicShares, paidShares);

    totalPostViews += viewsCount;
    totalPostLikes += likesCount;

    const resolvedTitle = vid.title || postNode?.message || vid.description || boost?.creative?.title || boost?.creative?.body || '';
    const rawPermalink = postNode?.permalinkUrl || vid.permalink_url;
    const resolvedUrl = rawPermalink
      ? (rawPermalink.startsWith('http') ? rawPermalink : `https://www.facebook.com${rawPermalink}`)
      : `https://www.facebook.com/${vid.id}`;

    await upsertSocialPost({
      company_id: account.company_id,
      social_account_id: account.id,
      platform: 'facebook',
      external_post_id: `video_${vid.id}`,
      post_url: resolvedUrl,
      title: resolvedTitle ? String(resolvedTitle).slice(0, 140) : 'Facebook Video / Reel',
      caption: postNode?.message || vid.description || null,
      media_type: 'reel',
      thumbnail_url: vid.picture || boost?.creative?.thumbnailUrl || null,
      published_at: publishedAt,
      report_month: reportMonth,
      likes_count: likesCount,
      views_count: viewsCount,
      comments_count: commentsCount,
      shares_count: sharesCount,
      is_banner: false,
      raw_metrics: {
        likesCount,
        organicLikes,
        paidLikes,
        commentsCount,
        organicComments,
        paidComments,
        sharesCount,
        organicShares,
        paidShares,
        viewsCount,
        organicViews,
        paidViews,
        paidImpressions: boost?.paidImpressions || 0,
        adSpend: boost?.adSpend || 0,
        isBoosted: Boolean(boost),
        fromVideosEdge: true
      },
      last_synced_at: now
    });
    syncedCount++;
  }

  // Upsert unpublished / dark boosted Facebook ads belonging to this Page
  if (activeBoostMap?.byFbStoryId) {
    for (const [storyId, boost] of activeBoostMap.byFbStoryId.entries()) {
      if (seenFbStoryIds.has(storyId)) continue;
      if (boost.creative?.storyPageId && boost.creative.storyPageId !== pageId) continue;

      const publishedAt = boost.creative?.createdTime ? new Date(boost.creative.createdTime) : now;
      const reportMonth = formatMonthKey(publishedAt) || formatMonthKey(now);
      if (!reportMonth) continue;

      const caption = boost.creative?.body || null;
      const titleText = boost.creative?.title || caption || boost.adNames?.[0] || 'Facebook Boosted Ad';
      const isDarkVideo = Boolean(boost.creative?.isVideo);

      totalPostViews += boost.paidViews;
      totalPostLikes += boost.paidLikes;

      await upsertSocialPost({
        company_id: account.company_id,
        social_account_id: account.id,
        platform: 'facebook',
        external_post_id: storyId,
        post_url: `https://www.facebook.com/${storyId}`,
        title: String(titleText).slice(0, 140),
        caption,
        media_type: isDarkVideo ? 'video' : 'banner',
        thumbnail_url: boost.creative?.thumbnailUrl || null,
        published_at: publishedAt,
        report_month: reportMonth,
        likes_count: boost.paidLikes,
        views_count: boost.paidViews,
        comments_count: boost.paidComments,
        shares_count: boost.paidShares,
        is_banner: !isDarkVideo && boost.paidViews === 0,
        raw_metrics: {
          likesCount: boost.paidLikes,
          organicLikes: 0,
          paidLikes: boost.paidLikes,
          commentsCount: boost.paidComments,
          organicComments: 0,
          paidComments: boost.paidComments,
          sharesCount: boost.paidShares,
          organicShares: 0,
          paidShares: boost.paidShares,
          viewsCount: boost.paidViews,
          organicViews: 0,
          paidViews: boost.paidViews,
          paidImpressions: boost.paidImpressions,
          adSpend: boost.adSpend,
          adIds: boost.adIds,
          adNames: boost.adNames,
          isBoosted: true,
          isDarkPost: true
        },
        last_synced_at: now
      });
      syncedCount++;
    }
  }

  const finalPageViews = totalPostViews > 0 ? totalPostViews : await fetchFacebookPageLevelViews(pageId, token);

  await account.update({
    access_token: token,
    account_name: profile.account_name,
    account_url: profile.account_url,
    profile_picture_url: profile.profile_picture_url,
    followers_count: profile.followers_count,
    likes_count: profile.likes_count || totalPostLikes,
    total_views: finalPageViews,
    posts_count: Math.max(syncedCount, account.posts_count || 0),
    status: 'connected',
    last_synced_at: now,
    last_sync_status: 'success',
    last_error_message: null,
    metadata: {
      ...(account.metadata || {}),
      ...(profile.user_access_token ? { user_access_token: profile.user_access_token } : {}),
      linked_instagram: profile.linked_instagram || null,
      insight_warning: fbInsightWarning,
      ads_sync_warning: activeBoostMap?.warning || null
    }
  });

  return { postsSynced: syncedCount, profile };
}

// ─────────────────────────────────────────────────────────────────────────────
// Instagram Graph API Connector
// ─────────────────────────────────────────────────────────────────────────────

async function testInstagramConnection({ external_account_id, access_token }) {
  if (!external_account_id || !access_token) {
    throw new SocialApiError('Instagram Business Account ID and Access Token are required.', {
      platform: 'instagram',
      code: 'MISSING_CREDENTIALS',
      httpStatus: 400,
      isDisconnected: true
    });
  }

  const cleanIgId = external_account_id.trim();
  const cleanToken = access_token.replace(/\s+/g, '');
  const fields = 'id,username,name,followers_count,media_count,profile_picture_url';
  const url = `https://graph.facebook.com/${FB_GRAPH_VERSION}/${encodeURIComponent(cleanIgId)}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(cleanToken)}`;

  const { ok, status, data } = await fetchJsonWithTimeout(url);
  if (!ok || data.error) {
    throw classifyMetaError('instagram', status, data);
  }

  // Verify the token can also read Instagram media
  const mediaCheckUrl = `https://graph.facebook.com/${FB_GRAPH_VERSION}/${encodeURIComponent(data.id)}/media?fields=id&limit=1&access_token=${encodeURIComponent(cleanToken)}`;
  const mediaCheck = await fetchJsonWithTimeout(mediaCheckUrl);
  if (!mediaCheck.ok || mediaCheck.data?.error) {
    throw classifyMetaError('instagram', mediaCheck.status, mediaCheck.data);
  }

  return {
    external_account_id: data.id,
    account_name: data.name || (data.username ? `@${data.username}` : `Instagram ${data.id}`),
    account_handle: data.username ? `@${data.username}` : null,
    account_url: data.username ? `https://www.instagram.com/${data.username}/` : null,
    profile_picture_url: data.profile_picture_url || null,
    followers_count: Number(data.followers_count || 0),
    posts_count: Number(data.media_count || 0)
  };
}

function pickIgInsightMetric(list, names) {
  for (const name of names) {
    const match = list.find((m) => m.name === name);
    const val = match?.values?.[0]?.value ?? match?.total_value?.value;
    if (typeof val === 'number') return val;
  }
  return null;
}

function extractInlineIgInsights(item) {
  const list = item?.insights?.data;
  if (!Array.isArray(list)) {
    return {
      views: null,
      organicViews: null,
      totalViews: null,
      shares: null,
      organicShares: null,
      totalShares: null,
      likes: null,
      organicLikes: null,
      totalLikes: null,
      comments: null,
      organicComments: null,
      totalComments: null
    };
  }

  const totalViews = pickIgInsightMetric(list, ['total_views']);
  const organicViews = pickIgInsightMetric(list, ['views', 'plays', 'impressions', 'reach']);
  const views = totalViews !== null ? totalViews : organicViews;

  const totalShares = pickIgInsightMetric(list, ['total_shares']);
  const organicShares = pickIgInsightMetric(list, ['shares']);
  const shares = totalShares !== null ? totalShares : organicShares;

  const totalLikes = pickIgInsightMetric(list, ['total_likes']);
  const organicLikes = pickIgInsightMetric(list, ['likes']);
  const likes = totalLikes !== null ? totalLikes : organicLikes;

  const totalComments = pickIgInsightMetric(list, ['total_comments']);
  const organicComments = pickIgInsightMetric(list, ['comments']);
  const comments = totalComments !== null ? totalComments : organicComments;

  return {
    views,
    organicViews,
    totalViews,
    shares,
    organicShares,
    totalShares,
    likes,
    organicLikes,
    totalLikes,
    comments,
    organicComments,
    totalComments
  };
}

async function fetchInstagramMediaInsights(mediaId, accessToken, isVideoOrReel = true) {
  const acc = {
    views: null,
    organicViews: null,
    totalViews: null,
    shares: null,
    organicShares: null,
    totalShares: null,
    likes: null,
    organicLikes: null,
    totalLikes: null,
    comments: null,
    organicComments: null,
    totalComments: null,
    permissionError: null
  };

  const mergeExtracted = (extracted) => {
    for (const k of Object.keys(extracted)) {
      if (extracted[k] !== null && acc[k] === null) acc[k] = extracted[k];
    }
  };

  // 1. Fast combined lookup preferring total_* metrics (organic + boosted) then organic fallbacks
  const combinedAttempts = isVideoOrReel
    ? [
        'total_views,shares,reach,total_likes,total_comments',
        'views,shares,reach,total_likes,total_comments',
        'views,shares,reach,likes,comments',
        'views,shares,reach'
      ]
    : [
        'total_views,shares,total_likes,total_comments',
        'shares,views,total_likes,total_comments',
        'shares,views,likes,comments',
        'shares,views'
      ];

  for (const combinedMetrics of combinedAttempts) {
    try {
      const combinedUrl = `https://graph.facebook.com/${FB_GRAPH_VERSION}/${encodeURIComponent(mediaId)}/insights?metric=${combinedMetrics}&access_token=${encodeURIComponent(accessToken)}`;
      const { ok, data } = await fetchJsonWithTimeout(combinedUrl, {}, 6000);
      if (ok && Array.isArray(data?.data) && data.data.length > 0) {
        mergeExtracted(extractInlineIgInsights({ insights: data }));
        if ((acc.totalViews !== null || acc.views !== null || !isVideoOrReel) && acc.shares !== null && acc.totalLikes !== null && acc.totalComments !== null) {
          return acc;
        }
        break;
      } else if (isMetaInsightPermissionError(data)) {
        acc.permissionError = data.error.message;
        return acc;
      }
    } catch {
      // Fall back to next metric combination or individual probes
    }
  }

  // Try standalone total_likes / total_comments whenever total_* wasn't returned inline
  if (acc.totalLikes === null) {
    const likeMetrics = acc.organicLikes === null ? ['total_likes', 'likes'] : ['total_likes'];
    for (const m of likeMetrics) {
      try {
        const lUrl = `https://graph.facebook.com/${FB_GRAPH_VERSION}/${encodeURIComponent(mediaId)}/insights?metric=${m}&access_token=${encodeURIComponent(accessToken)}`;
        const { ok, data } = await fetchJsonWithTimeout(lUrl, {}, 6000);
        if (ok && Array.isArray(data?.data) && data.data.length > 0) {
          mergeExtracted(extractInlineIgInsights({ insights: data }));
          if (acc.totalLikes !== null || acc.likes !== null) break;
        }
      } catch {
        // ignore unsupported metric
      }
    }
  }

  if (acc.totalComments === null) {
    const commentMetrics = acc.organicComments === null ? ['total_comments', 'comments'] : ['total_comments'];
    for (const m of commentMetrics) {
      try {
        const cUrl = `https://graph.facebook.com/${FB_GRAPH_VERSION}/${encodeURIComponent(mediaId)}/insights?metric=${m}&access_token=${encodeURIComponent(accessToken)}`;
        const { ok, data } = await fetchJsonWithTimeout(cUrl, {}, 6000);
        if (ok && Array.isArray(data?.data) && data.data.length > 0) {
          mergeExtracted(extractInlineIgInsights({ insights: data }));
          if (acc.totalComments !== null || acc.comments !== null) break;
        }
      } catch {
        // ignore unsupported metric
      }
    }
  }

  // 2. Fallback views probe for Reels/Videos
  if (isVideoOrReel && acc.views === null) {
    for (const metric of ['total_views', 'views', 'plays', 'impressions', 'reach']) {
      try {
        const url = `https://graph.facebook.com/${FB_GRAPH_VERSION}/${encodeURIComponent(mediaId)}/insights?metric=${metric}&access_token=${encodeURIComponent(accessToken)}`;
        const { ok, data } = await fetchJsonWithTimeout(url, {}, 6000);
        if (ok && Array.isArray(data?.data) && data.data.length > 0) {
          mergeExtracted(extractInlineIgInsights({ insights: data }));
          if (acc.views !== null) break;
        } else if (isMetaInsightPermissionError(data)) {
          acc.permissionError = data.error.message;
          return acc;
        }
      } catch {
        // Ignore individual metric error and try next metric
      }
    }
  }

  // 3. Fallback shares probe across Reels/Videos/Carousels/Posts
  if (acc.shares === null) {
    try {
      const shareUrl = `https://graph.facebook.com/${FB_GRAPH_VERSION}/${encodeURIComponent(mediaId)}/insights?metric=shares&access_token=${encodeURIComponent(accessToken)}`;
      const { ok, data } = await fetchJsonWithTimeout(shareUrl, {}, 6000);
      if (ok && Array.isArray(data?.data) && data.data.length > 0) {
        mergeExtracted(extractInlineIgInsights({ insights: data }));
      } else if (isMetaInsightPermissionError(data)) {
        acc.permissionError = data.error.message;
      }
    } catch {
      // Shares insight is unsupported for some legacy media items
    }
  }

  return acc;
}

function buildIgMediaPageUrl(igUserId, fields, accessToken, afterCursor = null, limit = 25) {
  let url = `https://graph.facebook.com/${FB_GRAPH_VERSION}/${encodeURIComponent(igUserId)}/media?fields=${encodeURIComponent(fields)}&limit=${limit}&access_token=${encodeURIComponent(accessToken)}`;
  if (afterCursor) {
    url += `&after=${encodeURIComponent(afterCursor)}`;
  }
  return url;
}

async function syncInstagramAccount(account, { fullHistory = false, boostedAdsMap = null } = {}) {
  const token = (account.access_token || '').replace(/\s+/g, '');
  const igUserId = (account.external_account_id || '').trim();

  const profile = await testInstagramConnection({ external_account_id: igUserId, access_token: token });

  let activeBoostMap = boostedAdsMap;
  if (!activeBoostMap) {
    const { tokens, explicitAdAccountIds, companyAccounts } = await gatherCompanyMetaTokens(account.company_id, account);
    const targetPageIds = companyAccounts
      .filter(a => a.platform === 'facebook' && a.external_account_id)
      .map(a => String(a.external_account_id));
    activeBoostMap = await fetchMetaBoostedAdsMap({
      tokens,
      targetPageIds,
      targetIgUserIds: [igUserId],
      explicitAdAccountIds,
      fullHistory
    });
  }

  const maxPages = (!account.last_synced_at || fullHistory) ? 100 : 6;
  let mediaItems = [];
  const fieldTiers = [
    'id,caption,media_type,media_product_type,permalink,thumbnail_url,media_url,timestamp,like_count,comments_count,insights.metric(total_views,views,reach,shares,total_likes,total_comments)',
    'id,caption,media_type,media_product_type,permalink,thumbnail_url,media_url,timestamp,like_count,comments_count,insights.metric(views,reach,shares,total_likes,total_comments)',
    'id,caption,media_type,media_product_type,permalink,thumbnail_url,media_url,timestamp,like_count,comments_count,insights.metric(views,reach,shares,likes,comments)',
    'id,caption,media_type,media_product_type,permalink,thumbnail_url,media_url,timestamp,like_count,comments_count,insights.metric(views,reach)',
    'id,caption,media_type,media_product_type,permalink,thumbnail_url,media_url,timestamp,like_count,comments_count'
  ];
  let tierIdx = 0;
  let afterCursor = null;
  const pageLimitForTier = (idx) => (idx >= fieldTiers.length - 1 ? 50 : 25);
  let nextUrl = buildIgMediaPageUrl(igUserId, fieldTiers[tierIdx], token, null, pageLimitForTier(tierIdx));
  let pagesFetched = 0;

  while (nextUrl && pagesFetched < maxPages) {
    let res = null;
    try {
      res = await fetchJsonWithTimeout(nextUrl, {}, 30000);
    } catch (pageErr) {
      if (!pageErr.isTimeout || tierIdx >= fieldTiers.length - 1) throw pageErr;
    }

    // If inline insights fails or times out on a heavy page, gracefully downgrade field tier on that same page
    while ((!res || !res.ok || res.data?.error) && tierIdx < fieldTiers.length - 1) {
      tierIdx = !res ? fieldTiers.length - 1 : tierIdx + 1;
      const downgradedUrl = buildIgMediaPageUrl(igUserId, fieldTiers[tierIdx], token, afterCursor, pageLimitForTier(tierIdx));
      res = await fetchJsonWithRetry(downgradedUrl, {}, 30000, 1);
    }

    const { ok, status, data } = res;
    if (!ok || data.error) {
      throw classifyMetaError('instagram', status, data);
    }
    if (Array.isArray(data.data)) {
      mediaItems = mediaItems.concat(data.data);
    }
    afterCursor = data.paging?.cursors?.after || null;
    nextUrl = data.paging?.next
      ? buildIgMediaPageUrl(igUserId, fieldTiers[tierIdx], token, afterCursor, pageLimitForTier(tierIdx))
      : null;
    if (!afterCursor) {
      nextUrl = data.paging?.next || null;
    }
    pagesFetched++;
  }

  const now = new Date();
  let totalViews = 0;
  let totalLikes = 0;
  let syncedCount = 0;
  let igInsightWarning = null;
  let igInsightSuccessCount = 0;
  let igPermErrorCount = 0;
  let firstIgPermError = null;
  let igPermissionAbort = false;
  const seenIgMediaIds = new Set();
  const seenIgCodeKeys = new Set();

  // Fetch per-item insights in parallel chunks of 8 whenever inline insights did not return views/shares,
  // or for recent items (first 60) when total_likes/total_comments were missing inline (e.g. boosted posts).
  const igInsightsCache = new Map();
  const needLookup = [];
  for (let idx = 0; idx < mediaItems.length; idx++) {
    const item = mediaItems[idx];
    const productType = (item.media_product_type || item.media_type || 'POST').toUpperCase();
    const isVideoOrReel = productType === 'REELS' || item.media_type === 'VIDEO';
    const inline = extractInlineIgInsights(item);
    if (inline.views !== null || inline.shares !== null) {
      igInsightSuccessCount++;
    }
    const missingViews = isVideoOrReel && inline.views === null;
    const missingShares = inline.shares === null;
    const missingEngagementOnVideoOrRecent = (isVideoOrReel || idx < 120)
      && (idx < 300)
      && (inline.totalLikes === null || inline.totalComments === null);
    if (missingViews || missingShares || missingEngagementOnVideoOrRecent) {
      needLookup.push({ id: String(item.id), isVideoOrReel, inline });
    }
  }

  for (let i = 0; i < needLookup.length; i += 8) {
    if (igPermissionAbort) break;
    const chunk = needLookup.slice(i, i + 8);
    const results = await Promise.all(
      chunk.map(async (entry) => {
        const fetched = await fetchInstagramMediaInsights(entry.id, token, entry.isVideoOrReel);
        return { id: entry.id, fetched };
      })
    );
    for (const { id, fetched } of results) {
      igInsightsCache.set(id, fetched);
      if (fetched.views !== null || fetched.shares !== null) {
        igInsightSuccessCount++;
      }
      if (fetched.permissionError) {
        igPermErrorCount++;
        if (!firstIgPermError) firstIgPermError = fetched.permissionError;
      }
    }
    if (igPermErrorCount >= 5 && igInsightSuccessCount === 0) {
      igPermissionAbort = true;
    }
  }

  if (igPermErrorCount > 0 && igInsightSuccessCount === 0 && firstIgPermError) {
    igInsightWarning = `Instagram Insights permission missing on token (instagram_manage_insights required to read Views & Shares): ${firstIgPermError}`;
  }

  for (const item of mediaItems) {
    const publishedAt = new Date(item.timestamp);
    const reportMonth = formatMonthKey(publishedAt);
    if (!reportMonth) continue;

    const mediaIdStr = String(item.id);
    const codeKey = item.permalink ? normalizeSocialUrlMatchKey('instagram', item.permalink) : null;
    seenIgMediaIds.add(mediaIdStr);
    if (codeKey) seenIgCodeKeys.add(codeKey);

    const boost = activeBoostMap?.byIgMediaId?.get(mediaIdStr)
      || (codeKey ? activeBoostMap?.byIgShortcode?.get(codeKey) : null)
      || null;

    const productType = (item.media_product_type || item.media_type || 'POST').toUpperCase();
    const isVideoOrReel = productType === 'REELS' || item.media_type === 'VIDEO';

    const inline = extractInlineIgInsights(item);
    const fallbackInsight = igInsightsCache.get(mediaIdStr) || {};

    const organicLikes = Math.max(
      Number(item.like_count || 0),
      Number(inline.organicLikes ?? fallbackInsight.organicLikes ?? 0)
    );
    const apiTotalLikes = inline.totalLikes !== null ? inline.totalLikes : (fallbackInsight.totalLikes ?? null);
    const paidLikes = boost?.paidLikes || 0;
    const likesCount = reconcileOrganicAndPaid(organicLikes, apiTotalLikes, paidLikes);

    const organicComments = Math.max(
      Number(item.comments_count || 0),
      Number(inline.organicComments ?? fallbackInsight.organicComments ?? 0)
    );
    const apiTotalComments = inline.totalComments !== null ? inline.totalComments : (fallbackInsight.totalComments ?? null);
    const paidComments = boost?.paidComments || 0;
    const commentsCount = reconcileOrganicAndPaid(organicComments, apiTotalComments, paidComments);

    const organicShares = Number(inline.organicShares ?? fallbackInsight.organicShares ?? 0);
    const apiTotalShares = inline.totalShares !== null ? inline.totalShares : (fallbackInsight.totalShares ?? null);
    const paidShares = boost?.paidShares || 0;
    const sharesCount = reconcileOrganicAndPaid(organicShares, apiTotalShares, paidShares);

    const organicViews = Number(inline.organicViews ?? fallbackInsight.organicViews ?? 0);
    const apiTotalViews = inline.totalViews !== null ? inline.totalViews : (fallbackInsight.totalViews ?? null);
    const paidViews = boost?.paidViews || 0;
    const resolvedViews = reconcileOrganicAndPaid(organicViews, apiTotalViews, paidViews);

    let viewsCount = 0;
    let isBanner = !isVideoOrReel;
    if (resolvedViews > 0 || inline.views !== null || fallbackInsight.views !== null || paidViews > 0) {
      viewsCount = resolvedViews;
      if (viewsCount > 0 || isVideoOrReel) isBanner = false;
    }

    const isBoosted = Boolean(
      boost
      || (apiTotalLikes !== null && apiTotalLikes > organicLikes)
      || (apiTotalComments !== null && apiTotalComments > organicComments)
      || (apiTotalViews !== null && apiTotalViews > organicViews)
    );

    totalViews += viewsCount;
    totalLikes += likesCount;

    const mappedType = productType === 'REELS'
      ? 'reel'
      : item.media_type === 'VIDEO'
        ? 'video'
        : item.media_type === 'CAROUSEL_ALBUM'
          ? 'carousel'
          : 'banner';

    await upsertSocialPost({
      company_id: account.company_id,
      social_account_id: account.id,
      platform: 'instagram',
      external_post_id: mediaIdStr,
      post_url: item.permalink || null,
      title: item.caption ? item.caption.slice(0, 140) : `Instagram ${mappedType}`,
      caption: item.caption || null,
      media_type: mappedType,
      thumbnail_url: item.thumbnail_url || item.media_url || null,
      published_at: publishedAt,
      report_month: reportMonth,
      likes_count: likesCount,
      views_count: viewsCount,
      comments_count: commentsCount,
      shares_count: sharesCount,
      is_banner: isBanner,
      raw_metrics: {
        likesCount,
        organicLikes,
        paidLikes: paidLikes || Math.max(0, likesCount - organicLikes),
        commentsCount,
        organicComments,
        paidComments: paidComments || Math.max(0, commentsCount - organicComments),
        sharesCount,
        organicShares,
        paidShares,
        viewsCount,
        organicViews,
        paidViews: paidViews || Math.max(0, viewsCount - organicViews),
        paidImpressions: boost?.paidImpressions || 0,
        adSpend: boost?.adSpend || 0,
        isBoosted,
        productType,
        mediaType: item.media_type
      },
      last_synced_at: now
    });
    syncedCount++;
  }

  // Upsert any boosted Instagram media/dark ads owned by this tenant not returned in /{igUserId}/media
  if (activeBoostMap?.byIgMediaId) {
    for (const [igIdKey, boost] of activeBoostMap.byIgMediaId.entries()) {
      if (seenIgMediaIds.has(igIdKey)) continue;
      if (boost.creative?.igCodeKey && seenIgCodeKeys.has(boost.creative.igCodeKey)) continue;
      if (!boost.creative?.igBelongsToTenantDarkPool) continue;

      const publishedAt = boost.creative?.createdTime ? new Date(boost.creative.createdTime) : now;
      const reportMonth = formatMonthKey(publishedAt) || formatMonthKey(now);
      if (!reportMonth) continue;

      const caption = boost.creative?.body || null;
      const titleText = boost.creative?.title || caption || boost.adNames?.[0] || 'Instagram Boosted Ad';
      const isDarkVideo = Boolean(boost.creative?.isVideo);

      totalViews += boost.paidViews;
      totalLikes += boost.paidLikes;

      await upsertSocialPost({
        company_id: account.company_id,
        social_account_id: account.id,
        platform: 'instagram',
        external_post_id: igIdKey,
        post_url: boost.creative?.igPermalink || null,
        title: String(titleText).slice(0, 140),
        caption,
        media_type: isDarkVideo ? 'reel' : 'banner',
        thumbnail_url: boost.creative?.thumbnailUrl || null,
        published_at: publishedAt,
        report_month: reportMonth,
        likes_count: boost.paidLikes,
        views_count: boost.paidViews,
        comments_count: boost.paidComments,
        shares_count: boost.paidShares,
        is_banner: !isDarkVideo && boost.paidViews === 0,
        raw_metrics: {
          likesCount: boost.paidLikes,
          organicLikes: 0,
          paidLikes: boost.paidLikes,
          commentsCount: boost.paidComments,
          organicComments: 0,
          paidComments: boost.paidComments,
          sharesCount: boost.paidShares,
          organicShares: 0,
          paidShares: boost.paidShares,
          viewsCount: boost.paidViews,
          organicViews: 0,
          paidViews: boost.paidViews,
          paidImpressions: boost.paidImpressions,
          adSpend: boost.adSpend,
          adIds: boost.adIds,
          adNames: boost.adNames,
          isBoosted: true,
          isDarkPost: true
        },
        last_synced_at: now
      });
      syncedCount++;
    }
  }

  await account.update({
    access_token: token,
    account_name: profile.account_name,
    account_handle: profile.account_handle,
    account_url: profile.account_url,
    profile_picture_url: profile.profile_picture_url,
    followers_count: profile.followers_count,
    likes_count: totalLikes,
    total_views: totalViews,
    posts_count: profile.posts_count || syncedCount,
    status: 'connected',
    last_synced_at: now,
    last_sync_status: 'success',
    last_error_message: null,
    metadata: {
      ...(account.metadata || {}),
      insight_warning: igInsightWarning,
      ads_sync_warning: activeBoostMap?.warning || null
    }
  });

  return { postsSynced: syncedCount, profile };
}

// ─────────────────────────────────────────────────────────────────────────────
// YouTube Data API v3 Connector
// ─────────────────────────────────────────────────────────────────────────────

function parseYouTubeIdentifier(rawInput) {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) return { type: 'id', value: '' };

  if (trimmed.includes('youtube.com/') || trimmed.includes('youtu.be/')) {
    try {
      const u = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
      const parts = u.pathname.split('/').filter(Boolean);
      if (parts[0] === 'channel' && parts[1]) {
        return { type: 'id', value: parts[1] };
      }
      if (parts[0] && parts[0].startsWith('@')) {
        return { type: 'handle', value: parts[0] };
      }
      if (parts[0] === 'c' || parts[0] === 'user') {
        return { type: 'username', value: parts[1] || '' };
      }
    } catch {
      // fall through
    }
  }

  if (trimmed.startsWith('@')) {
    return { type: 'handle', value: trimmed };
  }
  return { type: 'id', value: trimmed };
}

async function refreshYouTubeOAuthToken(account) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!account.refresh_token || !clientId || !clientSecret) {
    return null;
  }

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: account.refresh_token,
    grant_type: 'refresh_token'
  });

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString()
  });

  const data = await res.json();
  if (!res.ok || !data.access_token) {
    return null;
  }

  const expiresAt = data.expires_in ? new Date(Date.now() + data.expires_in * 1000) : null;
  await account.update({
    access_token: data.access_token,
    token_expires_at: expiresAt
  });
  return data.access_token;
}

async function youtubeFetch(url, { apiKey, accessToken, account }) {
  const headers = {};
  let finalUrl = url;

  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  } else if (apiKey) {
    const sep = finalUrl.includes('?') ? '&' : '?';
    finalUrl = `${finalUrl}${sep}key=${encodeURIComponent(apiKey)}`;
  }

  let res = await fetchJsonWithTimeout(finalUrl, { headers });

  if (res.status === 401 && account?.refresh_token) {
    const newToken = await refreshYouTubeOAuthToken(account);
    if (newToken) {
      res = await fetchJsonWithTimeout(url, {
        headers: { Authorization: `Bearer ${newToken}` }
      });
    }
  }

  if (!res.ok || res.data?.error) {
    throw classifyYouTubeError(res.status, res.data);
  }
  return res.data;
}

async function testYouTubeConnection({ external_account_id, api_key, access_token, account = null }) {
  const effectiveKey = (api_key || process.env.YOUTUBE_API_KEY || '').trim();
  const effectiveToken = (access_token || '').trim();

  if (!external_account_id && !effectiveToken) {
    throw new SocialApiError('YouTube Channel ID (or @handle) is required.', {
      platform: 'youtube',
      code: 'MISSING_CHANNEL_ID',
      httpStatus: 400,
      isDisconnected: true
    });
  }

  if (!effectiveKey && !effectiveToken) {
    throw new SocialApiError('YouTube Data API Key or OAuth Access Token is required.', {
      platform: 'youtube',
      code: 'MISSING_CREDENTIALS',
      httpStatus: 400,
      isDisconnected: true
    });
  }

  const parsed = parseYouTubeIdentifier(external_account_id);
  let filterParam = '';
  if (!parsed.value && effectiveToken) {
    filterParam = 'mine=true';
  } else if (parsed.type === 'handle') {
    filterParam = `forHandle=${encodeURIComponent(parsed.value)}`;
  } else if (parsed.type === 'username') {
    filterParam = `forUsername=${encodeURIComponent(parsed.value)}`;
  } else {
    filterParam = `id=${encodeURIComponent(parsed.value)}`;
  }

  const url = `https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics,contentDetails&${filterParam}`;
  const data = await youtubeFetch(url, { apiKey: effectiveKey, accessToken: effectiveToken, account });

  const channel = data?.items?.[0];
  if (!channel) {
    throw new SocialApiError(`YouTube channel "${external_account_id}" was not found.`, {
      platform: 'youtube',
      code: 'YT_CHANNEL_NOT_FOUND',
      httpStatus: 404,
      isDisconnected: false
    });
  }

  return {
    external_account_id: channel.id,
    account_name: channel.snippet?.title || `YouTube Channel ${channel.id}`,
    account_handle: channel.snippet?.customUrl || null,
    account_url: `https://www.youtube.com/channel/${channel.id}`,
    profile_picture_url: channel.snippet?.thumbnails?.medium?.url || channel.snippet?.thumbnails?.default?.url || null,
    followers_count: Number(channel.statistics?.subscriberCount || 0),
    total_views: Number(channel.statistics?.viewCount || 0),
    posts_count: Number(channel.statistics?.videoCount || 0),
    uploads_playlist_id: channel.contentDetails?.relatedPlaylists?.uploads || null
  };
}

async function syncYouTubeAccount(account, { fullHistory = false } = {}) {
  const effectiveKey = (account.api_key || process.env.YOUTUBE_API_KEY || '').trim();
  const effectiveToken = (account.access_token || '').trim();

  const profile = await testYouTubeConnection({
    external_account_id: account.external_account_id,
    api_key: effectiveKey,
    access_token: effectiveToken,
    account
  });

  const uploadsPlaylistId = profile.uploads_playlist_id;
  const videoIds = [];
  const maxPages = (!account.last_synced_at || fullHistory) ? 100 : 6;

  if (uploadsPlaylistId) {
    let pageToken = '';
    let pages = 0;
    do {
      const pageParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
      const plUrl = `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&playlistId=${encodeURIComponent(uploadsPlaylistId)}&maxResults=50${pageParam}`;
      const plData = await youtubeFetch(plUrl, { apiKey: effectiveKey, accessToken: effectiveToken, account });
      for (const item of (plData.items || [])) {
        const vidId = item.contentDetails?.videoId || item.snippet?.resourceId?.videoId;
        if (vidId) videoIds.push(vidId);
      }
      pageToken = plData.nextPageToken || '';
      pages++;
    } while (pageToken && pages < maxPages);
  }

  const now = new Date();
  let syncedCount = 0;
  let totalLikes = 0;

  for (let i = 0; i < videoIds.length; i += 50) {
    const batch = videoIds.slice(i, i + 50);
    const vidUrl = `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${encodeURIComponent(batch.join(','))}`;
    const vidData = await youtubeFetch(vidUrl, { apiKey: effectiveKey, accessToken: effectiveToken, account });

    for (const video of (vidData.items || [])) {
      const publishedAt = new Date(video.snippet?.publishedAt);
      const reportMonth = formatMonthKey(publishedAt);
      if (!reportMonth) continue;

      const viewsCount = Number(video.statistics?.viewCount || 0);
      const likesCount = Number(video.statistics?.likeCount || 0);
      const commentsCount = Number(video.statistics?.commentCount || 0);
      totalLikes += likesCount;

      await upsertSocialPost({
        company_id: account.company_id,
        social_account_id: account.id,
        platform: 'youtube',
        external_post_id: String(video.id),
        post_url: `https://www.youtube.com/watch?v=${video.id}`,
        title: video.snippet?.title || 'YouTube Video',
        caption: video.snippet?.description || null,
        media_type: 'video',
        thumbnail_url: video.snippet?.thumbnails?.medium?.url || video.snippet?.thumbnails?.default?.url || null,
        published_at: publishedAt,
        report_month: reportMonth,
        likes_count: likesCount,
        views_count: viewsCount,
        comments_count: commentsCount,
        shares_count: 0,
        is_banner: false,
        raw_metrics: video.statistics || {},
        last_synced_at: now
      });
      syncedCount++;
    }
  }

  await account.update({
    external_account_id: profile.external_account_id,
    account_name: profile.account_name,
    account_handle: profile.account_handle,
    account_url: profile.account_url,
    profile_picture_url: profile.profile_picture_url,
    followers_count: profile.followers_count,
    likes_count: totalLikes,
    total_views: profile.total_views,
    posts_count: profile.posts_count || syncedCount,
    status: 'connected',
    last_synced_at: now,
    last_sync_status: 'success',
    last_error_message: null,
    metadata: {
      ...(account.metadata || {}),
      uploads_playlist_id: uploadsPlaylistId
    }
  });

  return { postsSynced: syncedCount, profile };
}

// ─────────────────────────────────────────────────────────────────────────────
// Post Upsert & Monthly Metrics Aggregation
// ─────────────────────────────────────────────────────────────────────────────

function normalizeSocialUrlMatchKey(platform, rawUrl) {
  if (!rawUrl) return null;
  const trimmed = String(rawUrl).trim().toLowerCase().split('#')[0].split('?')[0].replace(/\/+$/, '');
  if (!trimmed) return null;
  if (platform === 'instagram') {
    const m = trimmed.match(/instagram\.com\/(?:p|reel|reels|tv)\/([^/]+)/);
    if (m && m[1]) return `ig_code:${m[1]}`;
  }
  return trimmed;
}

async function upsertSocialPost(payload) {
  const existing = await SocialPost.findOne({
    where: {
      company_id: payload.company_id,
      platform: payload.platform,
      external_post_id: payload.external_post_id
    }
  });

  if (existing) {
    await existing.update(payload);
    return existing;
  }

  // If this is a live API post and a historical Excel-imported row exists for the same URL,
  // upgrade that historical row in-place so metrics stay current instead of creating duplicates.
  if (!String(payload.external_post_id || '').startsWith('excel_') && payload.post_url) {
    const incomingKey = normalizeSocialUrlMatchKey(payload.platform, payload.post_url);
    if (incomingKey) {
      const excelCandidates = await SocialPost.findAll({
        where: {
          company_id: payload.company_id,
          platform: payload.platform,
          external_post_id: { [Op.like]: 'excel_%' }
        }
      });
      const matchedExcel = excelCandidates.find(
        (row) => normalizeSocialUrlMatchKey(payload.platform, row.post_url) === incomingKey
      );
      if (matchedExcel) {
        await matchedExcel.update(payload);
        return matchedExcel;
      }
    }
  }

  return await SocialPost.create(payload);
}

async function recalculateCompanyMonthlyMetrics(companyId) {
  const posts = await SocialPost.findAll({
    where: { company_id: companyId },
    attributes: ['id', 'platform', 'report_month', 'likes_count', 'views_count', 'raw_metrics']
  });

  const accounts = await SocialAccount.findAll({
    where: { company_id: companyId, is_active: true }
  });

  const currentMonth = formatMonthKey(new Date());
  const monthBuckets = {};

  const ensureBucket = (monthKey) => {
    if (!monthBuckets[monthKey]) {
      monthBuckets[monthKey] = {
        fb_likes: 0,
        insta_likes: 0,
        fb_views: 0,
        insta_views: 0,
        total_posts: 0,
        fb_posts: 0,
        insta_posts: 0,
        youtube_posts: 0,
        youtube_views: 0,
        _contentGroups: new Set()
      };
    }
    return monthBuckets[monthKey];
  };

  for (const post of posts) {
    const b = ensureBucket(post.report_month);
    const likes = Number(post.likes_count || 0);
    const views = Number(post.views_count || 0);
    const groupKey = post.raw_metrics?.contentGroup || `post_${post.id}`;
    b._contentGroups.add(groupKey);
    b.total_posts = b._contentGroups.size;

    if (post.platform === 'facebook') {
      b.fb_likes += likes;
      b.fb_views += views;
      b.fb_posts += 1;
    } else if (post.platform === 'instagram') {
      b.insta_likes += likes;
      b.insta_views += views;
      b.insta_posts += 1;
    } else if (post.platform === 'youtube') {
      b.youtube_views += views;
      b.youtube_posts += 1;
    }
  }

  // Always ensure current month exists if the company has any connected accounts
  if (accounts.length > 0 && currentMonth) {
    ensureBucket(currentMonth);
  }

  // Sum latest followers / subscribers from active accounts by platform
  let liveFbFollowers = 0;
  let liveInstaFollowers = 0;
  let liveYoutubeSubscribers = 0;

  for (const acc of accounts) {
    const count = Number(acc.followers_count || 0);
    if (acc.platform === 'facebook') liveFbFollowers += count;
    if (acc.platform === 'instagram') liveInstaFollowers += count;
    if (acc.platform === 'youtube') liveYoutubeSubscribers += count;
  }

  const now = new Date();
  const existingMetrics = await SocialMonthlyMetric.findAll({
    where: { company_id: companyId }
  });
  const existingByMonth = new Map(existingMetrics.map(m => [m.report_month, m]));

  for (const [reportMonth, agg] of Object.entries(monthBuckets)) {
    const existing = existingByMonth.get(reportMonth);
    const isCurrentMonth = reportMonth === currentMonth;

    const payload = {
      company_id: companyId,
      report_month: reportMonth,
      month_label: formatMonthLabel(reportMonth),
      fb_likes: agg.fb_likes,
      insta_likes: agg.insta_likes,
      fb_views: agg.fb_views,
      insta_views: agg.insta_views,
      total_posts: agg.total_posts,
      fb_posts: agg.fb_posts,
      insta_posts: agg.insta_posts,
      youtube_posts: agg.youtube_posts,
      youtube_views: agg.youtube_views,
      youtube_subscribers: isCurrentMonth
        ? liveYoutubeSubscribers
        : Number(existing?.youtube_subscribers || 0),
      insta_followers: isCurrentMonth
        ? liveInstaFollowers
        : Number(existing?.insta_followers || 0),
      fb_followers: isCurrentMonth
        ? liveFbFollowers
        : Number(existing?.fb_followers || 0),
      last_synced_at: now
    };

    if (existing) {
      await existing.update(payload);
    } else {
      await SocialMonthlyMetric.create(payload);
    }
  }

  return await SocialMonthlyMetric.findAll({
    where: { company_id: companyId },
    order: [['report_month', 'ASC']]
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Notification Alert on Disconnection / Sync Failure
// ─────────────────────────────────────────────────────────────────────────────

async function notifySocialSyncFailure(companyId, account, errorMessage) {
  try {
    const since = new Date(Date.now() - 12 * 60 * 60 * 1000);
    const existing = await Notification.findOne({
      where: {
        company_id: companyId,
        type: 'Social Sync Alert',
        title: { [Op.like]: `%${account.platform}%` },
        created_at: { [Op.gt]: since }
      }
    });
    if (existing) return;

    const admins = await User.findAll({
      where: {
        company_id: companyId,
        role: 'company_admin',
        status: 'active'
      }
    });

    const platformLabel = account.platform.charAt(0).toUpperCase() + account.platform.slice(1);
    const title = `${platformLabel} Sync Disconnected`;
    const message = `${account.account_name || platformLabel}: ${errorMessage}`;

    for (const admin of admins) {
      await Notification.create({
        company_id: companyId,
        user_id: admin.id,
        title,
        message,
        type: 'Social Sync Alert',
        is_read: false
      });
    }

    emitToCompany(companyId, 'notification', {
      id: Date.now(),
      title,
      message,
      type: 'Social Sync Alert',
      createdAt: new Date()
    });
  } catch (err) {
    console.error('[SocialSync] Failed to emit disconnection notification:', err.message);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Orchestrators (Single Account, Single Company, Cron Sweep)
// ─────────────────────────────────────────────────────────────────────────────

async function testAccountConnection(platform, credentials) {
  if (platform === 'facebook') return await testFacebookConnection(credentials);
  if (platform === 'instagram') return await testInstagramConnection(credentials);
  if (platform === 'youtube') return await testYouTubeConnection(credentials);
  throw new SocialApiError(`Unsupported platform: ${platform}`, { platform, code: 'UNSUPPORTED_PLATFORM', httpStatus: 400 });
}

async function syncSingleSocialAccount(account, triggerType = 'manual', { fullHistory = false, boostedAdsMap = null } = {}) {
  const startedAt = new Date();
  let result = null;
  let error = null;

  try {
    if (account.platform === 'facebook') {
      result = await syncFacebookAccount(account, { fullHistory, boostedAdsMap });
    } else if (account.platform === 'instagram') {
      result = await syncInstagramAccount(account, { fullHistory, boostedAdsMap });
    } else if (account.platform === 'youtube') {
      result = await syncYouTubeAccount(account, { fullHistory });
    } else {
      throw new SocialApiError(`Unsupported platform: ${account.platform}`, { platform: account.platform });
    }

    await SocialSyncLog.create({
      company_id: account.company_id,
      social_account_id: account.id,
      platform: account.platform,
      trigger_type: triggerType,
      status: 'success',
      posts_synced: result.postsSynced || 0,
      started_at: startedAt,
      completed_at: new Date()
    });

    return {
      accountId: account.id,
      platform: account.platform,
      accountName: account.account_name,
      status: 'success',
      postsSynced: result.postsSynced || 0
    };
  } catch (err) {
    error = err;
    const errMsg = err.message || 'Unknown synchronization error.';
    const errCode = err.code || 'SYNC_ERROR';
    const isDisconnected = Boolean(err.isDisconnected);

    await account.update({
      status: isDisconnected ? 'error' : account.status,
      last_sync_status: 'failed',
      last_error_message: errMsg
    });

    await SocialSyncLog.create({
      company_id: account.company_id,
      social_account_id: account.id,
      platform: account.platform,
      trigger_type: triggerType,
      status: 'failed',
      posts_synced: 0,
      error_code: errCode,
      error_message: errMsg,
      started_at: startedAt,
      completed_at: new Date()
    });

    if (isDisconnected) {
      await notifySocialSyncFailure(account.company_id, account, errMsg);
    }

    return {
      accountId: account.id,
      platform: account.platform,
      accountName: account.account_name,
      status: 'failed',
      errorCode: errCode,
      error: errMsg,
      isDisconnected
    };
  }
}

async function syncCompanySocialMedia(companyId, { accountId = null, platform = null, triggerType = 'manual', fullHistory = false } = {}) {
  const company = await Company.findByPk(companyId);
  if (!company) {
    throw new Error('Company not found.');
  }

  const where = {
    company_id: companyId,
    is_active: true,
    status: { [Op.ne]: 'disconnected' }
  };
  if (accountId) where.id = accountId;
  if (platform && platform !== 'all') where.platform = platform;

  const accounts = await SocialAccount.findAll({ where });

  if (accounts.length === 0) {
    return {
      companyId,
      syncedAt: new Date(),
      totalAccounts: 0,
      results: [],
      overallStatus: 'no_accounts'
    };
  }

  // Pre-fetch Meta Marketing API boosted post insights once for all Meta accounts of this company
  let companyBoostedAdsMap = null;
  const hasMetaAccount = accounts.some(a => a.platform === 'facebook' || a.platform === 'instagram');
  if (hasMetaAccount) {
    try {
      const { tokens, explicitAdAccountIds, companyAccounts } = await gatherCompanyMetaTokens(companyId);
      const targetPageIds = companyAccounts
        .filter(a => a.platform === 'facebook' && a.external_account_id)
        .map(a => String(a.external_account_id));
      const targetIgUserIds = companyAccounts
        .filter(a => a.platform === 'instagram' && a.external_account_id)
        .map(a => String(a.external_account_id));
      for (const acc of companyAccounts) {
        if (acc.platform === 'facebook' && acc.metadata?.linked_instagram?.id) {
          targetIgUserIds.push(String(acc.metadata.linked_instagram.id));
        }
      }
      companyBoostedAdsMap = await fetchMetaBoostedAdsMap({
        tokens,
        targetPageIds,
        targetIgUserIds,
        explicitAdAccountIds,
        fullHistory
      });
    } catch (boostErr) {
      console.warn('[SocialSync] Non-fatal boosted ads lookup error:', boostErr.message);
    }
  }

  const results = [];
  for (const account of accounts) {
    const res = await syncSingleSocialAccount(account, triggerType, {
      fullHistory,
      boostedAdsMap: companyBoostedAdsMap
    });
    results.push(res);
  }

  await recalculateCompanyMonthlyMetrics(companyId);

  const syncedAt = new Date();
  await company.update({ last_social_sync_at: syncedAt });

  try {
    emitToCompany(companyId, 'social_synced', { companyId, syncedAt });
  } catch {
    // Non-fatal if socket server is not initialized (e.g. CLI/script)
  }

  const successes = results.filter(r => r.status === 'success').length;
  const failures = results.filter(r => r.status === 'failed').length;
  const overallStatus = failures === 0 ? 'success' : successes > 0 ? 'partial' : 'failed';

  return {
    companyId,
    syncedAt,
    totalAccounts: accounts.length,
    successes,
    failures,
    overallStatus,
    results
  };
}

async function runDueSocialMediaSyncs() {
  const companies = await Company.findAll({
    where: { status: 'active' },
    include: [{
      model: SocialAccount,
      where: { is_active: true, status: 'connected' },
      required: true
    }]
  });

  const now = Date.now();
  const summary = [];

  for (const company of companies) {
    const intervalHours = parseIntervalHours(company.social_sync_interval || '6h');
    if (intervalHours === null) continue; // manual only

    const lastSync = company.last_social_sync_at ? new Date(company.last_social_sync_at).getTime() : 0;
    const dueMs = intervalHours * 60 * 60 * 1000;

    if (!lastSync || (now - lastSync) >= dueMs) {
      try {
        const res = await syncCompanySocialMedia(company.id, { triggerType: 'scheduled' });
        summary.push(res);
      } catch (err) {
        console.error(`[SocialSyncCron] Failed syncing company ${company.id}:`, err.message);
      }
    }
  }

  return summary;
}

module.exports = {
  SocialApiError,
  formatMonthKey,
  formatMonthLabel,
  parseMetaAdInsight,
  reconcileOrganicAndPaid,
  extractInlineIgInsights,
  testAccountConnection,
  syncSingleSocialAccount,
  syncCompanySocialMedia,
  recalculateCompanyMonthlyMetrics,
  runDueSocialMediaSyncs
};
