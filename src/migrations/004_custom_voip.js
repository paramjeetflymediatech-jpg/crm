/**
 * Migration: 004_custom_voip
 *
 * Adds self-hosted Cloud VoIP / Telephony configuration columns to `companies`
 * and `provider` tracking column to `call_logs`.
 *
 * Run with: node src/migrations/004_custom_voip.js
 */

require('dotenv').config();
const { sequelize, testConnection } = require('../lib/db');

async function runMigration() {
  await testConnection();
  const q = (sql) => sequelize.query(sql);

  console.log('\n🚀 Running migration: 004_custom_voip\n');

  try {
    const ensureColumn = async (tableName, colName, definition) => {
      const [rows] = await q(
        `SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${tableName}' AND COLUMN_NAME = '${colName}'`
      );
      if (!rows || rows.length === 0) {
        await q(`ALTER TABLE \`${tableName}\` ADD COLUMN \`${colName}\` ${definition}`);
        console.log(`  + Added ${tableName}.${colName}`);
      } else {
        console.log(`  = ${tableName}.${colName} already exists`);
      }
    };

    await ensureColumn('companies', 'voip_enabled', 'TINYINT(1) NOT NULL DEFAULT 0');
    await ensureColumn('companies', 'voip_provider', "VARCHAR(32) NOT NULL DEFAULT 'freeswitch'");
    await ensureColumn('companies', 'voip_server_url', 'VARCHAR(512) NULL');
    await ensureColumn('companies', 'voip_api_key', 'VARCHAR(255) NULL');
    await ensureColumn('companies', 'voip_webhook_secret', 'VARCHAR(255) NULL');
    await ensureColumn('companies', 'voip_did_number', 'VARCHAR(32) NULL');
    await ensureColumn('companies', 'voip_dialplan_context', "VARCHAR(64) NOT NULL DEFAULT 'crm-outbound'");
    await ensureColumn('call_logs', 'provider', "VARCHAR(32) NOT NULL DEFAULT 'manual'");

    console.log('\n✅ Migration 004_custom_voip completed successfully!\n');
  } catch (error) {
    console.error('\n❌ Migration 004 failed:', error.message, '\n');
    process.exit(1);
  } finally {
    await sequelize.close();
  }
}

runMigration();
