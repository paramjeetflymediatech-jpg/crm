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
  whatsapp_lead_forward_enabled: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
    allowNull: false
  },
  whatsapp_lead_forward_numbers: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  whatsapp_lead_forward_template_name: {
    type: DataTypes.STRING,
    allowNull: true
  },
  telegram_lead_forward_enabled: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
    allowNull: false
  },
  telegram_bot_token: {
    type: DataTypes.STRING(255),
    allowNull: true
  },
  telegram_chat_ids: {
    type: DataTypes.TEXT,
    allowNull: true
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
  voip_enabled: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
    allowNull: false
  },
  voip_provider: {
    type: DataTypes.STRING(32),
    defaultValue: 'freeswitch',
    allowNull: false
  },
  voip_server_url: {
    type: DataTypes.STRING(512),
    allowNull: true
  },
  voip_api_key: {
    type: DataTypes.STRING(255),
    allowNull: true
  },
  voip_webhook_secret: {
    type: DataTypes.STRING(255),
    allowNull: true
  },
  voip_did_number: {
    type: DataTypes.STRING(32),
    allowNull: true
  },
  voip_dialplan_context: {
    type: DataTypes.STRING(64),
    defaultValue: 'crm-outbound',
    allowNull: false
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
