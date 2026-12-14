const { DataTypes } = require('sequelize');
const { sequelize } = require('../lib/db');
const Company = require('./company');
const SocialAccount = require('./socialAccount');

const SocialPost = sequelize.define('SocialPost', {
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
  social_account_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: {
      model: SocialAccount,
      key: 'id'
    },
    onDelete: 'SET NULL'
  },
  platform: {
    type: DataTypes.ENUM('facebook', 'instagram', 'youtube'),
    allowNull: false
  },
  external_post_id: {
    type: DataTypes.STRING(255),
    allowNull: false
  },
  post_url: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  title: {
    type: DataTypes.STRING(500),
    allowNull: true
  },
  caption: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  media_type: {
    type: DataTypes.STRING(50),
    defaultValue: 'post',
    allowNull: false
  },
  thumbnail_url: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  published_at: {
    type: DataTypes.DATE,
    allowNull: false
  },
  report_month: {
    type: DataTypes.STRING(7), // YYYY-MM
    allowNull: false
  },
  likes_count: {
    type: DataTypes.INTEGER,
    defaultValue: 0,
    allowNull: false
  },
  views_count: {
    type: DataTypes.BIGINT,
    defaultValue: 0,
    allowNull: false
  },
  comments_count: {
    type: DataTypes.INTEGER,
    defaultValue: 0,
    allowNull: false
  },
  shares_count: {
    type: DataTypes.INTEGER,
    defaultValue: 0,
    allowNull: false
  },
  is_banner: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
    allowNull: false
  },
  raw_metrics: {
    type: DataTypes.JSON,
    allowNull: true
  },
  last_synced_at: {
    type: DataTypes.DATE,
    allowNull: true
  }
}, {
  tableName: 'social_posts',
  underscored: true,
  indexes: [
    {
      name: 'uniq_social_post_company_platform_ext',
      unique: true,
      fields: ['company_id', 'platform', 'external_post_id']
    },
    {
      name: 'idx_social_post_company_month',
      fields: ['company_id', 'report_month']
    },
    {
      name: 'idx_social_post_company_published',
      fields: ['company_id', 'published_at']
    }
  ]
});

module.exports = SocialPost;
