const { DataTypes } = require('sequelize');
const { sequelize } = require('../lib/db');
const Company = require('./company');
const SocialAccount = require('./socialAccount');

const SocialSyncLog = sequelize.define('SocialSyncLog', {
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
    type: DataTypes.ENUM('facebook', 'instagram', 'youtube', 'all'),
    allowNull: false
  },
  trigger_type: {
    type: DataTypes.ENUM('scheduled', 'manual', 'import'),
    defaultValue: 'manual',
    allowNull: false
  },
  status: {
    type: DataTypes.ENUM('success', 'partial', 'failed'),
    allowNull: false
  },
  posts_synced: {
    type: DataTypes.INTEGER,
    defaultValue: 0,
    allowNull: false
  },
  error_code: {
    type: DataTypes.STRING(100),
    allowNull: true
  },
  error_message: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  started_at: {
    type: DataTypes.DATE,
    allowNull: false
  },
  completed_at: {
    type: DataTypes.DATE,
    allowNull: true
  }
}, {
  tableName: 'social_sync_logs',
  underscored: true,
  indexes: [
    {
      name: 'idx_social_sync_company_started',
      fields: ['company_id', 'started_at']
    }
  ]
});

module.exports = SocialSyncLog;
