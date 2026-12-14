const { DataTypes } = require('sequelize');
const { sequelize } = require('../lib/db');
const Company = require('./company');

const SocialAccount = sequelize.define('SocialAccount', {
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
  platform: {
    type: DataTypes.ENUM('facebook', 'instagram', 'youtube'),
    allowNull: false
  },
  account_name: {
    type: DataTypes.STRING,
    allowNull: true
  },
  account_handle: {
    type: DataTypes.STRING,
    allowNull: true
  },
  external_account_id: {
    type: DataTypes.STRING,
    allowNull: false
  },
  access_token: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  refresh_token: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  api_key: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  token_expires_at: {
    type: DataTypes.DATE,
    allowNull: true
  },
  profile_picture_url: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  account_url: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  status: {
    type: DataTypes.ENUM('connected', 'disconnected', 'error'),
    defaultValue: 'connected',
    allowNull: false
  },
  is_active: {
    type: DataTypes.BOOLEAN,
    defaultValue: true,
    allowNull: false
  },
  followers_count: {
    type: DataTypes.BIGINT,
    defaultValue: 0,
    allowNull: false
  },
  likes_count: {
    type: DataTypes.BIGINT,
    defaultValue: 0,
    allowNull: false
  },
  total_views: {
    type: DataTypes.BIGINT,
    defaultValue: 0,
    allowNull: false
  },
  posts_count: {
    type: DataTypes.INTEGER,
    defaultValue: 0,
    allowNull: false
  },
  last_synced_at: {
    type: DataTypes.DATE,
    allowNull: true
  },
  last_sync_status: {
    type: DataTypes.ENUM('never', 'success', 'failed'),
    defaultValue: 'never',
    allowNull: false
  },
  last_error_message: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  metadata: {
    type: DataTypes.JSON,
    allowNull: true
  }
}, {
  tableName: 'social_accounts',
  underscored: true,
  indexes: [
    {
      name: 'uniq_social_acc_company_platform_ext',
      unique: true,
      fields: ['company_id', 'platform', 'external_account_id']
    }
  ]
});

module.exports = SocialAccount;
