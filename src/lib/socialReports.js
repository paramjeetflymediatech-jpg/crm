const { Op } = require('sequelize');
const crypto = require('crypto');
const {
  Company,
  SocialAccount,
  SocialPost,
  SocialMonthlyMetric,
  SocialSyncLog
} = require('../models');
const {
  formatMonthKey,
  formatMonthLabel,
  recalculateCompanyMonthlyMetrics
} = require('./socialSync');
const {
  buildXlsxBuffer,
  parseXlsxSheets,
  excelSerialToDate
} = require('./xlsxCodec');

async function resolveTargetCompanyId(request, explicitCompanyId = null, { allowAll = false } = {}) {
  const user = request.user;
  if (user.role !== 'super_admin') {
    return request.companyId || user.company_id;
  }

  let targetId = explicitCompanyId;
  if (!targetId) {
    const url = new URL(request.url);
    targetId = url.searchParams.get('companyId');
  }
  if (allowAll && (targetId === 'all' || (!targetId && !user.company_id))) {
    return 'all';
  }
  if (!targetId && user.company_id) {
    targetId = user.company_id;
  }
  if (!targetId) {
    const firstCompany = await Company.findOne({ order: [['id', 'ASC']] });
    if (firstCompany) targetId = firstCompany.id;
  }
  return targetId ? Number(targetId) : null;
}

function maskSecret(val) {
  if (!val || typeof val !== 'string') return '';
  if (val.length <= 8) return '••••••••';
  return `${val.slice(0, 4)}••••${val.slice(-4)}`;
}

function sanitizeAccount(acc, companyMap = null) {
  const json = typeof acc.toJSON === 'function' ? acc.toJSON() : { ...acc };
  const comp = json.Company || (companyMap ? companyMap.get(json.company_id) : null);
  return {
    id: json.id,
    company_id: json.company_id,
    company_name: comp?.company_name || null,
    platform: json.platform,
    account_name: json.account_name,
    account_handle: json.account_handle,
    external_account_id: json.external_account_id,
    profile_picture_url: json.profile_picture_url,
    account_url: json.account_url,
    status: json.status,
    is_active: json.is_active,
    followers_count: Number(json.followers_count || 0),
    likes_count: Number(json.likes_count || 0),
    total_views: Number(json.total_views || 0),
    posts_count: Number(json.posts_count || 0),
    last_synced_at: json.last_synced_at,
    last_sync_status: json.last_sync_status,
    last_error_message: json.last_error_message,
    has_access_token: Boolean(json.access_token),
    has_api_key: Boolean(json.api_key),
    masked_token: maskSecret(json.access_token || json.api_key),
    insight_warning: [json.metadata?.insight_warning, json.metadata?.ads_sync_warning].filter(Boolean).join(' • ') || null,
    ads_sync_warning: json.metadata?.ads_sync_warning || null,
    has_user_token: Boolean(json.metadata?.user_access_token),
    metadata: json.metadata ? { ...json.metadata, user_access_token: json.metadata.user_access_token ? 'configured' : undefined } : null,
    created_at: json.created_at || json.createdAt,
    updated_at: json.updated_at || json.updatedAt
  };
}

function buildDateRangeWhere(companyId, { startDate, endDate, platform } = {}) {
  const where = {};
  if (companyId && companyId !== 'all') {
    where.company_id = companyId;
  }
  if (platform && platform !== 'all') {
    where.platform = platform;
  }
  if (startDate || endDate) {
    where.published_at = {};
    if (startDate) {
      where.published_at[Op.gte] = new Date(`${startDate}T00:00:00.000Z`);
    }
    if (endDate) {
      where.published_at[Op.lte] = new Date(`${endDate}T23:59:59.999Z`);
    }
  }
  return where;
}

async function getSocialDashboardData({ companyId, startDate = '', endDate = '', platform = 'all' }) {
  const isAllCompanies = companyId === 'all';
  const allCompanies = await Company.findAll({
    attributes: ['id', 'company_name', 'logo', 'status', 'social_sync_interval', 'last_social_sync_at'],
    order: [['company_name', 'ASC']]
  });
  const companyMap = new Map(allCompanies.map(c => [c.id, c]));

  let companyObj = null;
  if (isAllCompanies) {
    const latestSync = allCompanies.reduce((max, c) => {
      if (!c.last_social_sync_at) return max;
      const t = new Date(c.last_social_sync_at).getTime();
      return t > max ? t : max;
    }, 0);
    companyObj = {
      id: 'all',
      company_name: 'All Companies (Platform Overview)',
      logo: null,
      social_sync_interval: '6h',
      last_social_sync_at: latestSync ? new Date(latestSync) : null
    };
  } else {
    const company = await Company.findByPk(companyId, {
      attributes: ['id', 'company_name', 'logo', 'status', 'social_sync_interval', 'last_social_sync_at', 'facebook_page_id', 'facebook_access_token']
    });
    if (!company) {
      throw new Error('Company not found.');
    }
    const rawComp = company.toJSON();
    companyObj = {
      id: rawComp.id,
      company_name: rawComp.company_name,
      logo: rawComp.logo,
      status: rawComp.status,
      social_sync_interval: rawComp.social_sync_interval,
      last_social_sync_at: rawComp.last_social_sync_at,
      facebook_page_id: rawComp.facebook_page_id || null,
      has_facebook_lead_ads_creds: Boolean(rawComp.facebook_page_id && rawComp.facebook_access_token)
    };
  }

  const accWhere = isAllCompanies ? {} : { company_id: companyId };
  const accounts = await SocialAccount.findAll({
    where: accWhere,
    order: [['company_id', 'ASC'], ['platform', 'ASC'], ['id', 'ASC']]
  });
  const sanitizedAccounts = accounts.map(a => sanitizeAccount(a, companyMap));

  const postWhere = buildDateRangeWhere(companyId, { startDate, endDate, platform });
  const posts = await SocialPost.findAll({
    where: postWhere,
    order: [['published_at', 'DESC']]
  });

  // Stored monthly snapshots (for historical followers/subscribers)
  const monthlyWhere = isAllCompanies ? {} : { company_id: companyId };
  const storedMonthly = await SocialMonthlyMetric.findAll({
    where: monthlyWhere,
    order: [['report_month', 'ASC']]
  });
  const storedByMonth = new Map();
  for (const sm of storedMonthly) {
    const prev = storedByMonth.get(sm.report_month) || {
      youtube_subscribers: 0,
      insta_followers: 0,
      fb_followers: 0,
      last_synced_at: null
    };
    prev.youtube_subscribers += Number(sm.youtube_subscribers || 0);
    prev.insta_followers += Number(sm.insta_followers || 0);
    prev.fb_followers += Number(sm.fb_followers || 0);
    if (sm.last_synced_at && (!prev.last_synced_at || new Date(sm.last_synced_at) > new Date(prev.last_synced_at))) {
      prev.last_synced_at = sm.last_synced_at;
    }
    storedByMonth.set(sm.report_month, prev);
  }

  // Aggregate posts by month within the selected date/platform filters
  const monthBuckets = new Map();
  const ensureMonth = (monthKey) => {
    if (!monthBuckets.has(monthKey)) {
      const stored = storedByMonth.get(monthKey);
      monthBuckets.set(monthKey, {
        report_month: monthKey,
        month: formatMonthLabel(monthKey),
        fb_likes: 0,
        insta_likes: 0,
        fb_views: 0,
        insta_views: 0,
        posts: 0,
        fb_posts: 0,
        insta_posts: 0,
        youtube_posts: 0,
        youtube_views: 0,
        youtube_subscribers: Number(stored?.youtube_subscribers || 0),
        insta_followers: Number(stored?.insta_followers || 0),
        fb_followers: Number(stored?.fb_followers || 0),
        last_synced_at: stored?.last_synced_at || null,
        _contentGroups: new Set()
      });
    }
    return monthBuckets.get(monthKey);
  };

  // Include stored months within date filter even if 0 posts (e.g. current month follower snapshot)
  const startMonthKey = startDate ? startDate.slice(0, 7) : null;
  const endMonthKey = endDate ? endDate.slice(0, 7) : null;
  for (const sm of storedMonthly) {
    if (startMonthKey && sm.report_month < startMonthKey) continue;
    if (endMonthKey && sm.report_month > endMonthKey) continue;
    if (!startDate && !endDate && platform === 'all') {
      ensureMonth(sm.report_month);
    }
  }

  // Platform totals over filtered posts
  const platformSummary = {
    facebook: { likes: 0, followers: 0, views: 0, posts: 0 },
    instagram: { likes: 0, followers: 0, views: 0, posts: 0 },
    youtube: { likes: 0, subscribers: 0, views: 0, posts: 0 }
  };

  for (const acc of sanitizedAccounts) {
    if (!acc.is_active) continue;
    if (acc.platform === 'facebook') platformSummary.facebook.followers += acc.followers_count;
    if (acc.platform === 'instagram') platformSummary.instagram.followers += acc.followers_count;
    if (acc.platform === 'youtube') platformSummary.youtube.subscribers += acc.followers_count;
  }

  for (const p of posts) {
    const likes = Number(p.likes_count || 0);
    const views = Number(p.views_count || 0);
    const bucket = ensureMonth(p.report_month);
    const groupKey = p.raw_metrics?.contentGroup || `post_${p.id}`;
    bucket._contentGroups.add(groupKey);
    bucket.posts = bucket._contentGroups.size;

    if (p.platform === 'facebook') {
      bucket.fb_likes += likes;
      bucket.fb_views += views;
      bucket.fb_posts += 1;
      platformSummary.facebook.likes += likes;
      platformSummary.facebook.views += views;
      platformSummary.facebook.posts += 1;
    } else if (p.platform === 'instagram') {
      bucket.insta_likes += likes;
      bucket.insta_views += views;
      bucket.insta_posts += 1;
      platformSummary.instagram.likes += likes;
      platformSummary.instagram.views += views;
      platformSummary.instagram.posts += 1;
    } else if (p.platform === 'youtube') {
      bucket.youtube_views += views;
      bucket.youtube_posts += 1;
      platformSummary.youtube.likes += likes;
      platformSummary.youtube.views += views;
      platformSummary.youtube.posts += 1;
    }
  }

  const monthlyReport = Array.from(monthBuckets.values())
    .sort((a, b) => a.report_month.localeCompare(b.report_month))
    .map(({ _contentGroups, ...rest }) => rest);

  // Fallback to account-level total_views if post-level views are 0 when no date filter is applied
  if (!startDate && !endDate) {
    const fbAccViews = sanitizedAccounts
      .filter(a => a.is_active && a.platform === 'facebook')
      .reduce((sum, a) => sum + a.total_views, 0);
    if (fbAccViews > 0 && platformSummary.facebook.views === 0) {
      platformSummary.facebook.views = fbAccViews;
    }

    const igAccViews = sanitizedAccounts
      .filter(a => a.is_active && a.platform === 'instagram')
      .reduce((sum, a) => sum + a.total_views, 0);
    if (igAccViews > 0 && platformSummary.instagram.views === 0) {
      platformSummary.instagram.views = igAccViews;
    }

    const ytAccViews = sanitizedAccounts
      .filter(a => a.is_active && a.platform === 'youtube')
      .reduce((sum, a) => sum + a.total_views, 0);
    if (ytAccViews > platformSummary.youtube.views && (platformSummary.youtube.posts === 0 || platformSummary.youtube.views === 0)) {
      platformSummary.youtube.views = ytAccViews;
    }
  }

  const monthlyTotals = monthlyReport.reduce((acc, row) => ({
    fb_likes: acc.fb_likes + row.fb_likes,
    insta_likes: acc.insta_likes + row.insta_likes,
    fb_views: acc.fb_views + row.fb_views,
    insta_views: acc.insta_views + row.insta_views,
    posts: acc.posts + row.posts,
    youtube_views: acc.youtube_views + row.youtube_views,
    youtube_subscribers: platformSummary.youtube.subscribers || row.youtube_subscribers,
    insta_followers: platformSummary.instagram.followers || row.insta_followers,
    fb_followers: platformSummary.facebook.followers || row.fb_followers
  }), {
    fb_likes: 0,
    insta_likes: 0,
    fb_views: 0,
    insta_views: 0,
    posts: 0,
    youtube_views: 0,
    youtube_subscribers: platformSummary.youtube.subscribers,
    insta_followers: platformSummary.instagram.followers,
    fb_followers: platformSummary.facebook.followers
  });

  // Fallback latest followers from historical sheet if live accounts aren't connected yet
  if (monthlyReport.length > 0) {
    const latest = monthlyReport[monthlyReport.length - 1];
    if (!platformSummary.facebook.followers && latest.fb_followers) {
      platformSummary.facebook.followers = latest.fb_followers;
      monthlyTotals.fb_followers = latest.fb_followers;
    }
    if (!platformSummary.instagram.followers && latest.insta_followers) {
      platformSummary.instagram.followers = latest.insta_followers;
      monthlyTotals.insta_followers = latest.insta_followers;
    }
    if (!platformSummary.youtube.subscribers && latest.youtube_subscribers) {
      platformSummary.youtube.subscribers = latest.youtube_subscribers;
      monthlyTotals.youtube_subscribers = latest.youtube_subscribers;
    }
  }

  const totalUniquePosts = new Set(posts.map(p => p.raw_metrics?.contentGroup || `post_${p.id}`)).size;

  const overall = {
    totalLikes: platformSummary.facebook.likes + platformSummary.instagram.likes + platformSummary.youtube.likes,
    totalViews: platformSummary.facebook.views + platformSummary.instagram.views + platformSummary.youtube.views,
    totalFollowers: platformSummary.facebook.followers + platformSummary.instagram.followers + platformSummary.youtube.subscribers,
    totalPosts: totalUniquePosts
  };

  const syncLogs = await SocialSyncLog.findAll({
    where: isAllCompanies ? {} : { company_id: companyId },
    order: [['started_at', 'DESC']],
    limit: 30
  });

  const syncAlerts = sanitizedAccounts
    .filter(a => a.status === 'error' || a.status === 'disconnected' || a.last_sync_status === 'failed')
    .map(a => ({
      accountId: a.id,
      companyId: a.company_id,
      companyName: a.company_name,
      platform: a.platform,
      accountName: a.account_name || a.external_account_id,
      status: a.status,
      message: a.last_error_message || `${a.platform} account is disconnected or needs re-authentication.`
    }));

  // Per-company breakdown for Super Admin All Companies view
  const companyBreakdown = isAllCompanies ? allCompanies.map((c) => {
    const cAccounts = sanitizedAccounts.filter(a => a.company_id === c.id && a.is_active);
    const cPosts = posts.filter(p => p.company_id === c.id);
    const uniquePosts = new Set(cPosts.map(p => p.raw_metrics?.contentGroup || `post_${p.id}`)).size;

    let fbLikes = 0, igLikes = 0, fbViews = 0, igViews = 0, ytViews = 0;
    for (const p of cPosts) {
      const l = Number(p.likes_count || 0);
      const v = Number(p.views_count || 0);
      if (p.platform === 'facebook') { fbLikes += l; fbViews += v; }
      else if (p.platform === 'instagram') { igLikes += l; igViews += v; }
      else if (p.platform === 'youtube') { ytViews += v; }
    }

    const fbFollowers = cAccounts.filter(a => a.platform === 'facebook').reduce((s, a) => s + a.followers_count, 0);
    const igFollowers = cAccounts.filter(a => a.platform === 'instagram').reduce((s, a) => s + a.followers_count, 0);
    const ytSubscribers = cAccounts.filter(a => a.platform === 'youtube').reduce((s, a) => s + a.followers_count, 0);
    const errorCount = cAccounts.filter(a => a.status === 'error' || a.last_sync_status === 'failed').length;

    return {
      company_id: c.id,
      company_name: c.company_name,
      status: c.status,
      connected_platforms: [...new Set(cAccounts.map(a => a.platform))],
      accounts_count: cAccounts.length,
      error_count: errorCount,
      posts: uniquePosts,
      fb_likes: fbLikes,
      insta_likes: igLikes,
      fb_views: fbViews,
      insta_views: igViews,
      youtube_views: ytViews,
      fb_followers: fbFollowers,
      insta_followers: igFollowers,
      youtube_subscribers: ytSubscribers,
      last_social_sync_at: c.last_social_sync_at
    };
  }) : [];

  const recentPosts = posts.slice(0, 50).map(p => ({
    id: p.id,
    company_id: p.company_id,
    company_name: companyMap.get(p.company_id)?.company_name || null,
    platform: p.platform,
    external_post_id: p.external_post_id,
    post_url: p.post_url,
    title: p.title,
    caption: p.caption,
    media_type: p.media_type,
    thumbnail_url: p.thumbnail_url,
    published_at: p.published_at,
    report_month: p.report_month,
    likes_count: Number(p.likes_count || 0),
    views_count: Number(p.views_count || 0),
    comments_count: Number(p.comments_count || 0),
    shares_count: Number(p.shares_count || 0),
    is_banner: Boolean(p.is_banner),
    last_synced_at: p.last_synced_at
  }));

  return {
    isAllCompanies,
    company: companyObj,
    companyBreakdown,
    accounts: sanitizedAccounts,
    summary: {
      overall,
      platforms: platformSummary
    },
    monthlyReport,
    monthlyTotals,
    recentPosts,
    syncLogs: syncLogs.map(l => ({
      ...l.toJSON(),
      company_name: companyMap.get(l.company_id)?.company_name || null
    })),
    syncAlerts
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Excel Export Builders
// ─────────────────────────────────────────────────────────────────────────────

function formatPostRowForExcel(p) {
  const pubDate = p.published_at ? new Date(p.published_at).toISOString().slice(0, 10) : '';
  return [
    pubDate,
    formatMonthLabel(p.report_month),
    p.platform.charAt(0).toUpperCase() + p.platform.slice(1),
    p.media_type || 'post',
    p.title || '',
    p.post_url || '',
    Number(p.likes_count || 0),
    p.is_banner ? 'banner' : Number(p.views_count || 0),
    Number(p.comments_count || 0),
    Number(p.shares_count || 0)
  ];
}

async function buildSocialExportWorkbook({ companyId, type = 'monthly', platform = 'all', startDate = '', endDate = '' }) {
  const isAllCompanies = companyId === 'all';
  const dashboard = await getSocialDashboardData({ companyId, startDate, endDate, platform });
  const posts = await SocialPost.findAll({
    where: buildDateRangeWhere(companyId, { startDate, endDate, platform }),
    include: isAllCompanies ? [{ model: Company, attributes: ['id', 'company_name'], required: false }] : [],
    order: [['published_at', 'DESC']]
  });

  const monthlyHeaders = [
    'Month',
    'Total FB Likes',
    'Total Insta Likes',
    'Facebook Views',
    'Insta Views',
    'Posts',
    'YouTube Views',
    'YouTube Subscribers',
    'Insta Followers',
    'FB Followers'
  ];

  const monthlyRows = dashboard.monthlyReport.map(m => [
    m.month,
    m.fb_likes,
    m.insta_likes,
    m.fb_views,
    m.insta_views,
    m.posts,
    m.youtube_views,
    m.youtube_subscribers,
    m.insta_followers,
    m.fb_followers
  ]);

  const monthlyTotalRow = [
    'Total',
    dashboard.monthlyTotals.fb_likes,
    dashboard.monthlyTotals.insta_likes,
    dashboard.monthlyTotals.fb_views,
    dashboard.monthlyTotals.insta_views,
    dashboard.monthlyTotals.posts,
    dashboard.monthlyTotals.youtube_views,
    dashboard.monthlyTotals.youtube_subscribers,
    dashboard.monthlyTotals.insta_followers,
    dashboard.monthlyTotals.fb_followers
  ];

  const postHeaders = isAllCompanies
    ? ['Company', 'Published Date', 'Month', 'Platform', 'Media Type', 'Title / Caption', 'Post Link', 'Likes', 'Views', 'Comments', 'Shares']
    : [
        'Published Date',
        'Month',
        'Platform',
        'Media Type',
        'Title / Caption',
        'Post Link',
        'Likes',
        'Views',
        'Comments',
        'Shares'
      ];

  const mapPostRow = (p) => (
    isAllCompanies ? [p.Company?.company_name || `Company #${p.company_id}`, ...formatPostRowForExcel(p)] : formatPostRowForExcel(p)
  );

  const sheets = [];

  if (type === 'monthly') {
    sheets.push({
      name: 'Monthly Performance',
      headers: monthlyHeaders,
      rows: monthlyRows,
      totalRow: monthlyTotalRow
    });
  } else if (type === 'posts') {
    sheets.push({
      name: 'Published Content',
      headers: postHeaders,
      rows: posts.map(mapPostRow)
    });
  } else if (type === 'platform') {
    const targetPlatforms = platform !== 'all' ? [platform] : ['facebook', 'instagram', 'youtube'];
    for (const plat of targetPlatforms) {
      const platLabel = plat.charAt(0).toUpperCase() + plat.slice(1);
      const platPosts = posts.filter(p => p.platform === plat);
      const totalLikes = platPosts.reduce((s, p) => s + Number(p.likes_count || 0), 0);
      const totalViews = platPosts.reduce((s, p) => s + Number(p.views_count || 0), 0);
      const totalComments = platPosts.reduce((s, p) => s + Number(p.comments_count || 0), 0);
      const totalShares = platPosts.reduce((s, p) => s + Number(p.shares_count || 0), 0);

      sheets.push({
        name: `${platLabel} Performance`,
        headers: postHeaders,
        rows: platPosts.map(mapPostRow),
        totalRow: isAllCompanies
          ? ['Total', `${platPosts.length} items`, '', platLabel, '', '', '', totalLikes, totalViews, totalComments, totalShares]
          : ['Total', `${platPosts.length} items`, platLabel, '', '', '', totalLikes, totalViews, totalComments, totalShares]
      });
    }
  } else {
    // 'historical' (complete)
    sheets.push({
      name: 'Monthly Performance',
      headers: monthlyHeaders,
      rows: monthlyRows,
      totalRow: monthlyTotalRow
    });

    if (isAllCompanies && dashboard.companyBreakdown?.length) {
      sheets.push({
        name: 'Company Breakdown',
        headers: [
          'Company', 'Status', 'Connected Platforms', 'Total FB Likes', 'Total Insta Likes',
          'Facebook Views', 'Insta Views', 'Posts', 'YouTube Views', 'YouTube Subscribers',
          'Insta Followers', 'FB Followers', 'Last Synced'
        ],
        rows: dashboard.companyBreakdown.map(cb => [
          cb.company_name,
          cb.status,
          cb.connected_platforms.join(', ') || 'None',
          cb.fb_likes,
          cb.insta_likes,
          cb.fb_views,
          cb.insta_views,
          cb.posts,
          cb.youtube_views,
          cb.youtube_subscribers,
          cb.insta_followers,
          cb.fb_followers,
          cb.last_social_sync_at ? new Date(cb.last_social_sync_at).toISOString().slice(0, 16).replace('T', ' ') : 'Never'
        ])
      });
    }

    const pSum = dashboard.summary.platforms;
    sheets.push({
      name: 'Platform Summary',
      headers: ['Platform', 'Followers / Subscribers', 'Total Likes', 'Total Views', 'Published Posts / Videos'],
      rows: [
        ['Facebook', pSum.facebook.followers, pSum.facebook.likes, pSum.facebook.views, pSum.facebook.posts],
        ['Instagram', pSum.instagram.followers, pSum.instagram.likes, pSum.instagram.views, pSum.instagram.posts],
        ['YouTube', pSum.youtube.subscribers, pSum.youtube.likes, pSum.youtube.views, pSum.youtube.posts]
      ],
      totalRow: [
        'Total',
        dashboard.summary.overall.totalFollowers,
        dashboard.summary.overall.totalLikes,
        dashboard.summary.overall.totalViews,
        dashboard.summary.overall.totalPosts
      ]
    });

    sheets.push({
      name: 'Published Content',
      headers: postHeaders,
      rows: posts.map(mapPostRow)
    });
  }

  const buffer = buildXlsxBuffer(sheets);
  const safeSlug = (dashboard.company.company_name || 'company').toLowerCase().replace(/[^a-z0-9]+/g, '_');
  const dateSuffix = new Date().toISOString().slice(0, 10);
  const filename = `${safeSlug}_social_${type}_${dateSuffix}.xlsx`;

  return { buffer, filename };
}

// ─────────────────────────────────────────────────────────────────────────────
// Historical Excel Importer (supports Grover 2 (2).xlsx + CRM Export format)
// ─────────────────────────────────────────────────────────────────────────────

function parseDateValue(raw) {
  if (!raw && raw !== 0) return null;
  if (typeof raw === 'number') {
    return excelSerialToDate(raw);
  }
  const str = String(raw).trim();
  if (!str) return null;
  if (/^\d{5}$/.test(str)) {
    return excelSerialToDate(Number(str));
  }
  const parsed = new Date(str);
  return isNaN(parsed.getTime()) ? null : parsed;
}

function parseNumericCell(val) {
  if (typeof val === 'number') return { num: Math.round(val), isBanner: false };
  const str = String(val || '').trim().toLowerCase();
  if (!str) return { num: 0, isBanner: false };
  if (str === 'banner') return { num: 0, isBanner: true };
  const cleaned = Number(str.replace(/,/g, ''));
  return { num: Number.isFinite(cleaned) ? Math.round(cleaned) : 0, isBanner: false };
}

function detectPlatformFromUrl(url) {
  const lower = String(url || '').toLowerCase();
  if (lower.includes('youtube.com') || lower.includes('youtu.be')) return 'youtube';
  if (lower.includes('facebook.com') || lower.includes('fb.watch')) return 'facebook';
  return 'instagram';
}

async function importSocialExcel({ companyId, buffer }) {
  const sheets = parseXlsxSheets(buffer);
  if (!sheets.length) {
    throw new Error('The uploaded Excel file does not contain any readable worksheets.');
  }

  const startedAt = new Date();
  let importedPosts = 0;
  let importedMonths = 0;
  const monthFollowerUpdates = new Map();

  for (const sheet of sheets) {
    if (!sheet.rows || sheet.rows.length < 2) continue;
    const headerRow = sheet.rows[0].map(h => String(h || '').trim().toLowerCase());
    const colIdx = (names) => headerRow.findIndex(h => names.includes(h));

    // Check if this is Grover-style combined sheet (Published Date + Post Link + FB Likes + Insta Likes...)
    const pubIdx = colIdx(['published date', 'date']);
    const linkIdx = colIdx(['post link', 'link', 'url']);
    const fbLikesIdx = colIdx(['fb likes', 'facebook likes']);
    const igLikesIdx = colIdx(['insta likes', 'instagram likes']);
    const fbViewsIdx = colIdx(['facebook views', 'fb views']);
    const igViewsIdx = colIdx(['insta views', 'instagram views']);
    const ytViewsIdx = colIdx(['youtube views', 'yt views']);

    const isGroverCombined = pubIdx !== -1 && (fbLikesIdx !== -1 || igLikesIdx !== -1 || ytViewsIdx !== -1);

    if (isGroverCombined) {
      const sheetSlug = sheet.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');

      // Check monthly summary columns on the right side (e.g. J..V)
      const summaryMonthIdx = headerRow.findIndex((h, i) => i > 5 && h === 'month');
      const ytSubIdx = colIdx(['youtube subscribers', 'yt subscribers']);
      const igFolIdx = colIdx(['insta followers', 'instagram followers']);
      const fbFolIdx = colIdx(['facebook followers', 'fb followers']);

      for (let r = 1; r < sheet.rows.length; r++) {
        const row = sheet.rows[r] || [];

        // Extract optional monthly follower/subscriber snapshots if populated
        if (summaryMonthIdx !== -1) {
          const mDate = parseDateValue(row[summaryMonthIdx]);
          const mKey = mDate ? formatMonthKey(mDate) : null;
          if (mKey) {
            const ytSub = ytSubIdx !== -1 ? parseNumericCell(row[ytSubIdx]).num : 0;
            const igFol = igFolIdx !== -1 ? parseNumericCell(row[igFolIdx]).num : 0;
            const fbFol = fbFolIdx !== -1 ? parseNumericCell(row[fbFolIdx]).num : 0;
            if (ytSub || igFol || fbFol) {
              const prev = monthFollowerUpdates.get(mKey) || { yt: 0, ig: 0, fb: 0 };
              monthFollowerUpdates.set(mKey, {
                yt: prev.yt + ytSub,
                ig: prev.ig + igFol,
                fb: prev.fb + fbFol
              });
            }
          }
        }

        const publishedAt = parseDateValue(row[pubIdx]);
        const reportMonth = publishedAt ? formatMonthKey(publishedAt) : null;
        if (!publishedAt || !reportMonth) continue;

        const postUrl = linkIdx !== -1 ? String(row[linkIdx] || '').trim() : '';
        const fbLikes = fbLikesIdx !== -1 ? parseNumericCell(row[fbLikesIdx]).num : 0;
        const igLikes = igLikesIdx !== -1 ? parseNumericCell(row[igLikesIdx]).num : 0;
        const fbViewsObj = fbViewsIdx !== -1 ? parseNumericCell(row[fbViewsIdx]) : { num: 0, isBanner: false };
        const igViewsObj = igViewsIdx !== -1 ? parseNumericCell(row[igViewsIdx]) : { num: 0, isBanner: false };
        const ytViews = ytViewsIdx !== -1 ? parseNumericCell(row[ytViewsIdx]).num : 0;

        const groupHash = crypto
          .createHash('sha1')
          .update(`${sheetSlug}|${reportMonth}|${publishedAt.toISOString().slice(0, 10)}|${postUrl}|${r}`)
          .digest('hex')
          .slice(0, 16);
        const contentGroup = `excel_${groupHash}`;

        const upsertPlatformRow = async (platform, likes, views, isBanner) => {
          const extId = `${contentGroup}_${platform}`;
          const mediaType = isBanner
            ? 'banner'
            : platform === 'youtube'
              ? 'video'
              : postUrl.includes('/reel/')
                ? 'reel'
                : 'post';

          const existing = await SocialPost.findOne({
            where: { company_id: companyId, platform, external_post_id: extId }
          });

          const payload = {
            company_id: companyId,
            social_account_id: null,
            platform,
            external_post_id: extId,
            post_url: postUrl || null,
            title: `${sheet.name} (${mediaType})`,
            caption: `Imported from ${sheet.name}`,
            media_type: mediaType,
            published_at: publishedAt,
            report_month: reportMonth,
            likes_count: likes,
            views_count: views,
            comments_count: 0,
            shares_count: 0,
            is_banner: isBanner,
            raw_metrics: { importedFromExcel: true, sheet: sheet.name, contentGroup },
            last_synced_at: startedAt
          };

          if (existing) await existing.update(payload);
          else await SocialPost.create(payload);
          importedPosts++;
        };

        const nativePlat = detectPlatformFromUrl(postUrl);
        if (fbLikes > 0 || fbViewsObj.num > 0 || fbViewsObj.isBanner || nativePlat === 'facebook') {
          await upsertPlatformRow('facebook', fbLikes, fbViewsObj.num, fbViewsObj.isBanner);
        }
        if (igLikes > 0 || igViewsObj.num > 0 || igViewsObj.isBanner || nativePlat === 'instagram') {
          await upsertPlatformRow('instagram', igLikes, igViewsObj.num, igViewsObj.isBanner);
        }
        if (ytViews > 0 || nativePlat === 'youtube') {
          await upsertPlatformRow('youtube', 0, ytViews, false);
        }
      }
      continue;
    }

    // Check standard CRM exported "Published Content" sheet
    const platIdx = colIdx(['platform']);
    if (pubIdx !== -1 && platIdx !== -1) {
      const typeIdx = colIdx(['media type']);
      const titleIdx = colIdx(['title / caption', 'title']);
      const likesIdx = colIdx(['likes']);
      const viewsIdx = colIdx(['views']);
      const commentsIdx = colIdx(['comments']);
      const sharesIdx = colIdx(['shares']);

      for (let r = 1; r < sheet.rows.length; r++) {
        const row = sheet.rows[r] || [];
        const publishedAt = parseDateValue(row[pubIdx]);
        const platform = String(row[platIdx] || '').trim().toLowerCase();
        if (!publishedAt || !['facebook', 'instagram', 'youtube'].includes(platform)) continue;

        const postUrl = linkIdx !== -1 ? String(row[linkIdx] || '').trim() : '';
        const viewsObj = viewsIdx !== -1 ? parseNumericCell(row[viewsIdx]) : { num: 0, isBanner: false };
        const extId = `import_${crypto.createHash('sha1').update(`${platform}|${publishedAt.toISOString()}|${postUrl}|${r}`).digest('hex').slice(0, 16)}`;

        const existing = await SocialPost.findOne({
          where: { company_id: companyId, platform, external_post_id: extId }
        });
        const payload = {
          company_id: companyId,
          social_account_id: null,
          platform,
          external_post_id: extId,
          post_url: postUrl || null,
          title: titleIdx !== -1 ? String(row[titleIdx] || '').slice(0, 400) : `${platform} Post`,
          media_type: typeIdx !== -1 ? String(row[typeIdx] || 'post').toLowerCase() : 'post',
          published_at: publishedAt,
          report_month: formatMonthKey(publishedAt),
          likes_count: likesIdx !== -1 ? parseNumericCell(row[likesIdx]).num : 0,
          views_count: viewsObj.num,
          comments_count: commentsIdx !== -1 ? parseNumericCell(row[commentsIdx]).num : 0,
          shares_count: sharesIdx !== -1 ? parseNumericCell(row[sharesIdx]).num : 0,
          is_banner: viewsObj.isBanner,
          raw_metrics: { importedFromExcel: true, sheet: sheet.name },
          last_synced_at: startedAt
        };
        if (existing) await existing.update(payload);
        else await SocialPost.create(payload);
        importedPosts++;
      }
    }
  }

  await recalculateCompanyMonthlyMetrics(companyId);

  // Apply any follower/subscriber snapshots extracted from monthly table
  for (const [mKey, fol] of monthFollowerUpdates.entries()) {
    const existing = await SocialMonthlyMetric.findOne({
      where: { company_id: companyId, report_month: mKey }
    });
    if (existing) {
      await existing.update({
        youtube_subscribers: fol.yt || existing.youtube_subscribers,
        insta_followers: fol.ig || existing.insta_followers,
        fb_followers: fol.fb || existing.fb_followers
      });
      importedMonths++;
    }
  }

  await SocialSyncLog.create({
    company_id: companyId,
    social_account_id: null,
    platform: 'all',
    trigger_type: 'import',
    status: 'success',
    posts_synced: importedPosts,
    started_at: startedAt,
    completed_at: new Date()
  });

  return { importedPosts, importedMonths, sheetsProcessed: sheets.length };
}

module.exports = {
  resolveTargetCompanyId,
  sanitizeAccount,
  getSocialDashboardData,
  buildSocialExportWorkbook,
  importSocialExcel
};
