/**
 * Migration: 006_telegram_lead_forward
 *
 * Adds instant Telegram lead alert columns on `companies`.
 *
 * Run with: node src/migrations/006_telegram_lead_forward.js
 */

require('dotenv').config();
const { sequelize, testConnection } = require('../lib/db');

async function runMigration() {
  await testConnection();
  const q = (sql) => sequelize.query(sql);

  console.log('\n🚀 Running migration: 006_telegram_lead_forward\n');

  try {
    const ensureCompanyColumn = async (colName, definition) => {
      const [rows] = await q(
        `SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'companies' AND COLUMN_NAME = '${colName}'`
      );
      if (!rows || rows.length === 0) {
        await q(`ALTER TABLE companies ADD COLUMN \`${colName}\` ${definition}`);
        console.log(`  + Added companies.${colName}`);
      } else {
        console.log(`  = companies.${colName} already exists`);
      }
    };

    await ensureCompanyColumn('telegram_lead_forward_enabled', 'TINYINT(1) NOT NULL DEFAULT 0');
    await ensureCompanyColumn('telegram_bot_token', 'VARCHAR(255) NULL');
    await ensureCompanyColumn('telegram_chat_ids', 'TEXT NULL');

    console.log('\n✅ Migration 006_telegram_lead_forward completed successfully!\n');
  } catch (error) {
    console.error('\n❌ Migration 006 failed:', error.message, '\n');
    process.exit(1);
  } finally {
    await sequelize.close();
  }
}

runMigration();
