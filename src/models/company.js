const { DataTypes } = require('sequelize');
const { sequelize } = require('../lib/db');

const Company = sequelize.define('Company', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  company_name: {
    type: DataTypes.STRING,
    allowNull: false
  },
  website: {
    type: DataTypes.STRING,
    allowNull: true
  },
  logo: {
    type: DataTypes.STRING,
    allowNull: true
  },
  email: {
    type: DataTypes.STRING,
    allowNull: true,
    validate: {
      isEmail: true
    }
  },
  phone: {
    type: DataTypes.STRING,
    allowNull: true
  },
  api_key: {
    type: DataTypes.STRING,
    allowNull: false,
    unique: true
  },
  facebook_page_id: {
    type: DataTypes.STRING,
    allowNull: true
  },
  facebook_access_token: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  whatsapp_auto_reply_enabled: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
    allowNull: false
  },
  whatsapp_phone_number_id: {
    type: DataTypes.STRING,
    allowNull: true
  },
  whatsapp_access_token: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  whatsapp_template_name: {
    type: DataTypes.STRING,
    allowNull: true
  },
  whatsapp_template_language: {
    type: DataTypes.STRING(20),
    defaultValue: 'en_US',
    allowNull: false
  },
  whatsapp_welcome_message: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  whatsapp_default_country_code: {
    type: DataTypes.STRING(8),
    defaultValue: '91',
    allowNull: false
  },
  social_sync_interval: {
    type: DataTypes.STRING(16),
    defaultValue: '6h',
    allowNull: false
  },
  last_social_sync_at: {
    type: DataTypes.DATE,
    allowNull: true
  },
  subscription_plan: {
    type: DataTypes.STRING,
    defaultValue: 'free', // e.g. free, professional, enterprise
    allowNull: false
  },
  status: {
    type: DataTypes.STRING,
    defaultValue: 'active', // active, suspended
    allowNull: false
  }
}, {
  tableName: 'companies',
  underscored: true
});

module.exports = Company;
