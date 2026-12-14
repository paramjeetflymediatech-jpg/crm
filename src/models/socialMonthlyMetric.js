const { DataTypes } = require('sequelize');
const { sequelize } = require('../lib/db');
const Company = require('./company');

const SocialMonthlyMetric = sequelize.define('SocialMonthlyMetric', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  company_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: {
      model: Company,
      key: 'id'
    },
    onDelete: 'CASCADE'
  },
  report_month: {
    type: DataTypes.STRING(7), // YYYY-MM
    allowNull: false
  },
  month_label: {
    type: DataTypes.STRING(32),
    allowNull: false
  },
  fb_likes: {
    type: DataTypes.BIGINT,
    defaultValue: 0,
    allowNull: false
  },
  insta_likes: {
    type: DataTypes.BIGINT,
    defaultValue: 0,
    allowNull: false
  },
  fb_views: {
    type: DataTypes.BIGINT,
    defaultValue: 0,
    allowNull: false
  },
  insta_views: {
    type: DataTypes.BIGINT,
    defaultValue: 0,
    allowNull: false
  },
  total_posts: {
    type: DataTypes.INTEGER,
    defaultValue: 0,
    allowNull: false
  },
  fb_posts: {
    type: DataTypes.INTEGER,
    defaultValue: 0,
    allowNull: false
  },
  insta_posts: {
    type: DataTypes.INTEGER,
    defaultValue: 0,
    allowNull: false
  },
  youtube_posts: {
    type: DataTypes.INTEGER,
    defaultValue: 0,
    allowNull: false
  },
  youtube_views: {
    type: DataTypes.BIGINT,
    defaultValue: 0,
    allowNull: false
  },
  youtube_subscribers: {
    type: DataTypes.BIGINT,
    defaultValue: 0,
    allowNull: false
  },
  insta_followers: {
    type: DataTypes.BIGINT,
    defaultValue: 0,
    allowNull: false
  },
  fb_followers: {
    type: DataTypes.BIGINT,
    defaultValue: 0,
    allowNull: false
  },
  last_synced_at: {
    type: DataTypes.DATE,
    allowNull: true
  }
}, {
  tableName: 'social_monthly_metrics',
  underscored: true,
  indexes: [
    {
      name: 'uniq_social_monthly_company_month',
      unique: true,
      fields: ['company_id', 'report_month']
    }
  ]
});

module.exports = SocialMonthlyMetric;
