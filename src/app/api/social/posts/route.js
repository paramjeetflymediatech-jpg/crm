const { NextResponse } = require('next/server');
const { Op } = require('sequelize');
const { SocialPost, Company } = require('@/models');
const { withApiAuth } = require('@/lib/apiGuard');
const { resolveTargetCompanyId } = require('@/lib/socialReports');

async function getHandler(request) {
  try {
    const targetCompanyId = await resolveTargetCompanyId(request, null, { allowAll: true });
    if (!targetCompanyId) {
      return NextResponse.json({ posts: [], total: 0, page: 1, pageSize: 20 });
    }

    const { searchParams } = new URL(request.url);
    const platform = searchParams.get('platform') || 'all';
    const mediaType = searchParams.get('mediaType') || 'all';
    const month = searchParams.get('month') || '';
    const startDate = searchParams.get('startDate') || '';
    const endDate = searchParams.get('endDate') || '';
    const search = (searchParams.get('search') || '').trim();
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
    const pageSize = Math.min(100, Math.max(5, parseInt(searchParams.get('pageSize') || '20', 10)));
    const sortByRaw = searchParams.get('sortBy') || 'published_at';
    const sortOrderRaw = (searchParams.get('sortOrder') || 'DESC').toUpperCase();

    const allowedSort = ['published_at', 'likes_count', 'views_count', 'comments_count', 'shares_count'];
    const sortBy = allowedSort.includes(sortByRaw) ? sortByRaw : 'published_at';
    const sortOrder = sortOrderRaw === 'ASC' ? 'ASC' : 'DESC';

    const where = {};
    if (targetCompanyId !== 'all') where.company_id = targetCompanyId;
    if (platform && platform !== 'all') where.platform = platform;
    if (mediaType && mediaType !== 'all') where.media_type = mediaType;
    if (month) where.report_month = month;

    if (startDate || endDate) {
      where.published_at = {};
      if (startDate) where.published_at[Op.gte] = new Date(`${startDate}T00:00:00.000Z`);
      if (endDate) where.published_at[Op.lte] = new Date(`${endDate}T23:59:59.999Z`);
    }

    if (search) {
      where[Op.or] = [
        { title: { [Op.like]: `%${search}%` } },
        { caption: { [Op.like]: `%${search}%` } },
        { post_url: { [Op.like]: `%${search}%` } }
      ];
    }

    const { count, rows } = await SocialPost.findAndCountAll({
      where,
      include: [{ model: Company, attributes: ['id', 'company_name'], required: false }],
      order: [[sortBy, sortOrder]],
      limit: pageSize,
      offset: (page - 1) * pageSize
    });

    return NextResponse.json({
      posts: rows.map(p => {
        const rm = p.raw_metrics && typeof p.raw_metrics === 'object' ? p.raw_metrics : {};
        const paidLikes = Number(rm.paidLikes || 0);
        const paidViews = Number(rm.paidViews || 0);
        const paidComments = Number(rm.paidComments || 0);
        const paidShares = Number(rm.paidShares || 0);
        const isBoosted = Boolean(
          rm.isBoosted || paidLikes > 0 || paidViews > 0 || paidComments > 0 || paidShares > 0 || Number(rm.adSpend || 0) > 0
        );

        return {
          id: p.id,
          company_id: p.company_id,
          company_name: p.Company?.company_name || null,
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
          is_boosted: isBoosted,
          is_dark_post: Boolean(rm.isDarkPost),
          ad_spend: Number(rm.adSpend || 0),
          boost_breakdown: isBoosted ? {
            organic_likes: Number(rm.organicLikes ?? Math.max(0, Number(p.likes_count || 0) - paidLikes)),
            paid_likes: paidLikes,
            organic_views: Number(rm.organicViews ?? Math.max(0, Number(p.views_count || 0) - paidViews)),
            paid_views: paidViews,
            organic_comments: Number(rm.organicComments ?? Math.max(0, Number(p.comments_count || 0) - paidComments)),
            paid_comments: paidComments,
            organic_shares: Number(rm.organicShares ?? Math.max(0, Number(p.shares_count || 0) - paidShares)),
            paid_shares: paidShares,
            paid_impressions: Number(rm.paidImpressions || 0)
          } : null,
          last_synced_at: p.last_synced_at
        };
      }),
      total: count,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(count / pageSize))
    }, {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate'
      }
    });
  } catch (error) {
    console.error('GET /api/social/posts Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export const GET = withApiAuth(getHandler);
