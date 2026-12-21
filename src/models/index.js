const { sequelize, Sequelize, testConnection } = require('../lib/db');

// Import Models
const Company = require('./company');
const User = require('./user');
const Lead = require('./lead');
const LeadStatus = require('./leadStatus');
const LeadSource = require('./leadSource');
const LeadNote = require('./leadNote');
const LeadActivity = require('./leadActivity');
const Notification = require('./notification');
const Task = require('./task');
const AuditLog = require('./auditLog');
const CallLog = require('./callLog');
const SocialAccount = require('./socialAccount');
const SocialPost = require('./socialPost');
const SocialMonthlyMetric = require('./socialMonthlyMetric');
const SocialSyncLog = require('./socialSyncLog');

// 1. Company Relationships
Company.hasMany(User, { foreignKey: 'company_id', onDelete: 'CASCADE' });
User.belongsTo(Company, { foreignKey: 'company_id' });

Company.hasMany(Lead, { foreignKey: 'company_id', onDelete: 'CASCADE' });
Lead.belongsTo(Company, { foreignKey: 'company_id' });

Company.hasMany(LeadStatus, { foreignKey: 'company_id', onDelete: 'CASCADE' });
LeadStatus.belongsTo(Company, { foreignKey: 'company_id' });

Company.hasMany(LeadSource, { foreignKey: 'company_id', onDelete: 'CASCADE' });
LeadSource.belongsTo(Company, { foreignKey: 'company_id' });

Company.hasMany(Notification, { foreignKey: 'company_id', onDelete: 'CASCADE' });
Notification.belongsTo(Company, { foreignKey: 'company_id' });

Company.hasMany(Task, { foreignKey: 'company_id', onDelete: 'CASCADE' });
Task.belongsTo(Company, { foreignKey: 'company_id' });

Company.hasMany(AuditLog, { foreignKey: 'company_id', onDelete: 'CASCADE' });
AuditLog.belongsTo(Company, { foreignKey: 'company_id' });

Company.hasMany(CallLog, { foreignKey: 'company_id', onDelete: 'CASCADE' });
CallLog.belongsTo(Company, { foreignKey: 'company_id' });

Company.hasMany(SocialAccount, { foreignKey: 'company_id', onDelete: 'CASCADE' });
SocialAccount.belongsTo(Company, { foreignKey: 'company_id' });

Company.hasMany(SocialPost, { foreignKey: 'company_id', onDelete: 'CASCADE' });
SocialPost.belongsTo(Company, { foreignKey: 'company_id' });

Company.hasMany(SocialMonthlyMetric, { foreignKey: 'company_id', onDelete: 'CASCADE' });
SocialMonthlyMetric.belongsTo(Company, { foreignKey: 'company_id' });

Company.hasMany(SocialSyncLog, { foreignKey: 'company_id', onDelete: 'CASCADE' });
SocialSyncLog.belongsTo(Company, { foreignKey: 'company_id' });

SocialAccount.hasMany(SocialPost, { foreignKey: 'social_account_id', onDelete: 'SET NULL' });
SocialPost.belongsTo(SocialAccount, { foreignKey: 'social_account_id' });

SocialAccount.hasMany(SocialSyncLog, { foreignKey: 'social_account_id', onDelete: 'SET NULL' });
SocialSyncLog.belongsTo(SocialAccount, { foreignKey: 'social_account_id' });

// 2. User Relationships
User.hasMany(Lead, { foreignKey: 'assigned_to', as: 'AssignedLeads', onDelete: 'SET NULL' });
Lead.belongsTo(User, { foreignKey: 'assigned_to', as: 'AssignedUser' });

User.hasMany(LeadNote, { foreignKey: 'user_id', onDelete: 'CASCADE' });
LeadNote.belongsTo(User, { foreignKey: 'user_id' });

User.hasMany(LeadActivity, { foreignKey: 'user_id', onDelete: 'SET NULL' });
LeadActivity.belongsTo(User, { foreignKey: 'user_id' });

User.hasMany(Notification, { foreignKey: 'user_id', onDelete: 'CASCADE' });
Notification.belongsTo(User, { foreignKey: 'user_id' });

User.hasMany(Task, { foreignKey: 'assigned_to', as: 'AssignedTasks', onDelete: 'CASCADE' });
Task.belongsTo(User, { foreignKey: 'assigned_to', as: 'AssignedUser' });

User.hasMany(AuditLog, { foreignKey: 'user_id', onDelete: 'SET NULL' });
AuditLog.belongsTo(User, { foreignKey: 'user_id' });

User.hasMany(CallLog, { foreignKey: 'user_id', onDelete: 'SET NULL' });
CallLog.belongsTo(User, { foreignKey: 'user_id' });

// 3. Lead Relationships
Lead.hasMany(LeadNote, { foreignKey: 'lead_id', as: 'Notes', onDelete: 'CASCADE' });
LeadNote.belongsTo(Lead, { foreignKey: 'lead_id' });

Lead.hasMany(LeadActivity, { foreignKey: 'lead_id', as: 'Activities', onDelete: 'CASCADE' });
LeadActivity.belongsTo(Lead, { foreignKey: 'lead_id' });

Lead.hasMany(Notification, { foreignKey: 'lead_id', onDelete: 'SET NULL' });
Notification.belongsTo(Lead, { foreignKey: 'lead_id' });

Lead.hasMany(Task, { foreignKey: 'lead_id', as: 'Tasks', onDelete: 'CASCADE' });
Task.belongsTo(Lead, { foreignKey: 'lead_id' });

Lead.hasMany(CallLog, { foreignKey: 'lead_id', as: 'CallLogs', onDelete: 'CASCADE' });
CallLog.belongsTo(Lead, { foreignKey: 'lead_id' });


// Sync database schema & Seed Defaults
async function syncDatabase(force = false) {
  try {
    await testConnection();

    // Prune redundant duplicate unique indexes created by Sequelize's sync({ alter: true }) bug
    console.log('Checking for redundant duplicate indexes...');
    const [duplicateIndexes] = await sequelize.query(`
      SELECT INDEX_NAME, TABLE_NAME 
      FROM information_schema.statistics 
      WHERE table_schema = DATABASE() 
        AND (INDEX_NAME REGEXP '^email_[0-9]+$' OR INDEX_NAME REGEXP '^api_key_[0-9]+$')
    `);

    if (duplicateIndexes && duplicateIndexes.length > 0) {
      console.log(`Found ${duplicateIndexes.length} redundant index(es) to clean up.`);
      for (const idx of duplicateIndexes) {
        try {
          console.log(`Dropping redundant index ${idx.INDEX_NAME} on table ${idx.TABLE_NAME}...`);
          await sequelize.query(`ALTER TABLE \`${idx.TABLE_NAME}\` DROP INDEX \`${idx.INDEX_NAME}\``);
        } catch (err) {
          console.warn(`Failed to drop index ${idx.INDEX_NAME} on table ${idx.TABLE_NAME}:`, err.message);
        }
      }
      console.log('Cleanup of redundant indexes completed.');
    }

    // Only alter in development, and only if requested or if we're not in production/pm2
    const isProduction = process.env.NODE_ENV === 'production';
    const shouldAlter = process.env.DB_ALTER === 'true' || (!isProduction && process.env.DB_ALTER !== 'false');

    if (force) {
      await sequelize.sync({ force: true });
      console.log('Database force-synced successfully.');
    } else if (shouldAlter) {
      await sequelize.sync({ alter: true });
      console.log('Database altered successfully.');
    } else {
      await sequelize.sync();
      console.log('Database synced successfully (no-alter mode).');
    }

    // Ensure incremental columns on existing `companies` table exist in production no-alter mode
    const ensureCompanyColumns = [
      ['whatsapp_auto_reply_enabled', 'TINYINT(1) NOT NULL DEFAULT 0'],
      ['whatsapp_phone_number_id', 'VARCHAR(255) NULL'],
      ['whatsapp_access_token', 'TEXT NULL'],
      ['whatsapp_template_name', 'VARCHAR(255) NULL'],
      ['whatsapp_template_language', "VARCHAR(20) NOT NULL DEFAULT 'en_US'"],
      ['whatsapp_welcome_message', 'TEXT NULL'],
      ['whatsapp_default_country_code', "VARCHAR(8) NOT NULL DEFAULT '91'"],
      ['whatsapp_lead_forward_enabled', 'TINYINT(1) NOT NULL DEFAULT 0'],
      ['whatsapp_lead_forward_numbers', 'TEXT NULL'],
      ['whatsapp_lead_forward_template_name', 'VARCHAR(255) NULL'],
      ['telegram_lead_forward_enabled', 'TINYINT(1) NOT NULL DEFAULT 0'],
      ['telegram_bot_token', 'VARCHAR(255) NULL'],
      ['telegram_chat_ids', 'TEXT NULL'],
      ['social_sync_interval', "VARCHAR(16) NOT NULL DEFAULT '6h'"],
      ['last_social_sync_at', 'DATETIME NULL'],
      ['voip_enabled', 'TINYINT(1) NOT NULL DEFAULT 0'],
      ['voip_provider', "VARCHAR(32) NOT NULL DEFAULT 'freeswitch'"],
      ['voip_server_url', 'VARCHAR(512) NULL'],
      ['voip_api_key', 'VARCHAR(255) NULL'],
      ['voip_webhook_secret', 'VARCHAR(255) NULL'],
      ['voip_did_number', 'VARCHAR(32) NULL'],
      ['voip_dialplan_context', "VARCHAR(64) NOT NULL DEFAULT 'crm-outbound'"]
    ];
    for (const [colName, definition] of ensureCompanyColumns) {
      const [cols] = await sequelize.query(
        `SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'companies' AND COLUMN_NAME = '${colName}'`
      );
      if (!cols || cols.length === 0) {
        await sequelize.query(`ALTER TABLE companies ADD COLUMN \`${colName}\` ${definition}`);
        console.log(`Added missing column companies.${colName}`);
      }
    }

    const ensureCallLogColumns = [
      ['provider', "VARCHAR(32) NOT NULL DEFAULT 'manual'"]
    ];
    for (const [colName, definition] of ensureCallLogColumns) {
      const [cols] = await sequelize.query(
        `SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'call_logs' AND COLUMN_NAME = '${colName}'`
      );
      if (!cols || cols.length === 0) {
        await sequelize.query(`ALTER TABLE call_logs ADD COLUMN \`${colName}\` ${definition}`);
        console.log(`Added missing column call_logs.${colName}`);
      }
    }

    // Seed default entities if table is empty
    const companyCount = await Company.count();
    if (companyCount === 0) {
      console.log('Seeding initial default tenant data...');
      const bcrypt = require('bcryptjs');

      // Create main Company
      const defaultCompany = await Company.create({
        company_name: 'Acme Corporates',
        website: 'https://acme.com',
        email: 'info@acme.com',
        phone: '+1 555 123 456',
        api_key: 'acme_wp_integration_key_xyz_2026',
        subscription_plan: 'enterprise',
        status: 'active'
      });

      // Create Lead Statuses
      const defaultStatuses = [
        { name: 'New', color: '#3b82f6', sort_order: 1 },
        { name: 'Contacted', color: '#eab308', sort_order: 2 },
        { name: 'Qualified', color: '#10b981', sort_order: 3 },
        { name: 'Follow Up', color: '#a855f7', sort_order: 4 },
        { name: 'Proposal Sent', color: '#f97316', sort_order: 5 },
        { name: 'Converted', color: '#22c55e', sort_order: 6 },
        { name: 'Lost', color: '#ef4444', sort_order: 7 }
      ];

      for (const status of defaultStatuses) {
        await LeadStatus.create({
          ...status,
          company_id: defaultCompany.id
        });
      }

      // Create Lead Sources
      const defaultSources = [
        'Contact Form',
        'Facebook Ads',
        'Google Ads',
        'Justdial',
        'Organic Search',
        'Referral'
      ];

      for (const source of defaultSources) {
        await LeadSource.create({
          source_name: source,
          company_id: defaultCompany.id
        });
      }

      // Create default passwords
      const hashedAdminPassword = await bcrypt.hash('admin123', 10);
      const hashedStaffPassword = await bcrypt.hash('staff123', 10);
      const hashedSuperPassword = await bcrypt.hash('super123', 10);

      // Create users
      // Super admin (no company bounds)
      await User.create({
        name: 'Super Administrator',
        email: 'super@crm.com',
        password: hashedSuperPassword,
        role: 'super_admin',
        status: 'active'
      });

      // Company Admin
      const companyAdmin = await User.create({
        company_id: defaultCompany.id,
        name: 'Acme Admin',
        email: 'admin@acme.com',
        password: hashedAdminPassword,
        role: 'company_admin',
        status: 'active'
      });

      // Staff User
      const staffUser = await User.create({
        company_id: defaultCompany.id,
        name: 'Acme Representative',
        email: 'staff@acme.com',
        password: hashedStaffPassword,
        role: 'staff',
        status: 'active'
      });

      // Seed mock leads
      const mockLeads = [
        {
          company_id: defaultCompany.id,
          assigned_to: staffUser.id,
          source: 'Contact Form',
          first_name: 'John',
          last_name: 'Doe',
          email: 'john.doe@example.com',
          phone: '+1 415 555 2671',
          subject: 'Roof Repair Inquiry',
          message: 'Hi, I need a quick quote for repairing a roof leak on my residential building.',
          status: 'New',
          priority: 'High',
          lead_score: 80
        },
        {
          company_id: defaultCompany.id,
          assigned_to: companyAdmin.id,
          source: 'Google Ads',
          first_name: 'Alice',
          last_name: 'Smith',
          email: 'alice.smith@example.com',
          phone: '+1 650 555 8891',
          subject: 'Enterprise CRM Consultation',
          message: 'Interested in scheduling a professional demo session for my company of 50 members.',
          status: 'Qualified',
          priority: 'Medium',
          lead_score: 65
        }
      ];

      for (const leadData of mockLeads) {
        const createdLead = await Lead.create(leadData);
        // Create initial activity logs
        await LeadActivity.create({
          lead_id: createdLead.id,
          user_id: null,
          action: 'Lead Created',
          description: `Lead registered via ${createdLead.source}.`
        });
      }

      console.log('Seeding completed successfully!');
    }
  } catch (error) {
    console.error('Error synchronizing database schema:', error);
  }
}

module.exports = {
  sequelize,
  Sequelize,
  Company,
  User,
  Lead,
  LeadStatus,
  LeadSource,
  LeadNote,
  LeadActivity,
  Notification,
  Task,
  AuditLog,
  CallLog,
  SocialAccount,
  SocialPost,
  SocialMonthlyMetric,
  SocialSyncLog,
  syncDatabase
};
