/**
 * Migration: 003_whatsapp_auto_reply
 *
 * Adds Meta WhatsApp Cloud API auto-reply configuration columns on `companies`.
 *
 * Run with: node src/migrations/003_whatsapp_auto_reply.js
 */

require('dotenv').config();
const { sequelize, testConnection } = require('../lib/db');

async function runMigration() {
  await testConnection();
  const q = (sql) => sequelize.query(sql);

  console.log('\n🚀 Running migration: 003_whatsapp_auto_reply\n');

  try {
    const ensureCompanyColumn = async (colName, definition) => {
      const [rows] = await q(
        `SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'companies' AND COLUMN_NAME = '${colName}'`
      );
      if (!rows || rows.length === 0) {
        await q(`ALTER TABLE companies ADD COLUMN ${colName} ${definition}`);
        console.log(`  + Added companies.${colName}`);
      } else {
        console.log(`  = companies.${colName} already exists`);
      }
    };

    await ensureCompanyColumn('whatsapp_auto_reply_enabled', 'TINYINT(1) NOT NULL DEFAULT 0');
    await ensureCompanyColumn('whatsapp_phone_number_id', 'VARCHAR(255) NULL');
    await ensureCompanyColumn('whatsapp_access_token', 'TEXT NULL');
    await ensureCompanyColumn('whatsapp_template_name', 'VARCHAR(255) NULL');
    await ensureCompanyColumn('whatsapp_template_language', "VARCHAR(20) NOT NULL DEFAULT 'en_US'");
    await ensureCompanyColumn('whatsapp_welcome_message', 'TEXT NULL');
    await ensureCompanyColumn('whatsapp_default_country_code', "VARCHAR(8) NOT NULL DEFAULT '91'");

    console.log('\n✅ Migration 003_whatsapp_auto_reply completed successfully!\n');
  } catch (error) {
    console.error('\n❌ Migration 003 failed:', error.message, '\n');
    process.exit(1);
  } finally {
    await sequelize.close();
  }
}

runMigration();
