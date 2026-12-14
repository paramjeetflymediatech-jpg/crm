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
      posts: rows.map(p => ({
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
        last_synced_at: p.last_synced_at
      })),
      total: count,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(count / pageSize))
    });
  } catch (error) {
    console.error('GET /api/social/posts Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export const GET = withApiAuth(getHandler);
