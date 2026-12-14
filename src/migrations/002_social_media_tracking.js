/**
 * Migration: 002_social_media_tracking
 *
 * Adds social media tracking tables (`social_accounts`, `social_posts`,
 * `social_monthly_metrics`, `social_sync_logs`) and sync columns on `companies`.
 *
 * Run with: node src/migrations/002_social_media_tracking.js
 */

require('dotenv').config();
const { sequelize, testConnection } = require('../lib/db');

async function runMigration() {
  await testConnection();
  const q = (sql) => sequelize.query(sql);

  console.log('\n🚀 Running migration: 002_social_media_tracking\n');

  try {
    console.log('  → companies (social sync columns)');
    const ensureCompanyColumn = async (colName, definition) => {
      const [rows] = await q(
        `SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'companies' AND COLUMN_NAME = '${colName}'`
      );
      if (!rows || rows.length === 0) {
        await q(`ALTER TABLE companies ADD COLUMN ${colName} ${definition}`);
      }
    };
    await ensureCompanyColumn('social_sync_interval', `VARCHAR(16) NOT NULL DEFAULT '6h'`);
    await ensureCompanyColumn('last_social_sync_at', `DATETIME NULL`);

    console.log('  → social_accounts');
    await q(`CREATE TABLE IF NOT EXISTS social_accounts (
      id                  INT AUTO_INCREMENT PRIMARY KEY,
      company_id          INT NOT NULL,
      platform            ENUM('facebook','instagram','youtube') NOT NULL,
      account_name        VARCHAR(255),
      account_handle      VARCHAR(255),
      external_account_id VARCHAR(255) NOT NULL,
      access_token        TEXT,
      refresh_token       TEXT,
      api_key             TEXT,
      token_expires_at    DATETIME NULL,
      profile_picture_url TEXT,
      account_url         TEXT,
      status              ENUM('connected','disconnected','error') NOT NULL DEFAULT 'connected',
      is_active           TINYINT(1) NOT NULL DEFAULT 1,
      followers_count     BIGINT NOT NULL DEFAULT 0,
      likes_count         BIGINT NOT NULL DEFAULT 0,
      total_views         BIGINT NOT NULL DEFAULT 0,
      posts_count         INT NOT NULL DEFAULT 0,
      last_synced_at      DATETIME NULL,
      last_sync_status    ENUM('never','success','failed') NOT NULL DEFAULT 'never',
      last_error_message  TEXT,
      metadata            JSON,
      created_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_social_acc_company_platform_ext (company_id, platform, external_account_id),
      FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`);

    console.log('  → social_posts');
    await q(`CREATE TABLE IF NOT EXISTS social_posts (
      id                INT AUTO_INCREMENT PRIMARY KEY,
      company_id        INT NOT NULL,
      social_account_id INT NULL,
      platform          ENUM('facebook','instagram','youtube') NOT NULL,
      external_post_id  VARCHAR(255) NOT NULL,
      post_url          TEXT,
      title             VARCHAR(500),
      caption           TEXT,
      media_type        VARCHAR(50) NOT NULL DEFAULT 'post',
      thumbnail_url     TEXT,
      published_at      DATETIME NOT NULL,
      report_month      VARCHAR(7) NOT NULL,
      likes_count       INT NOT NULL DEFAULT 0,
      views_count       BIGINT NOT NULL DEFAULT 0,
      comments_count    INT NOT NULL DEFAULT 0,
      shares_count      INT NOT NULL DEFAULT 0,
      is_banner         TINYINT(1) NOT NULL DEFAULT 0,
      raw_metrics       JSON,
      last_synced_at    DATETIME NULL,
      created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_social_post_company_platform_ext (company_id, platform, external_post_id),
      KEY idx_social_post_company_month (company_id, report_month),
      KEY idx_social_post_company_published (company_id, published_at),
      FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      FOREIGN KEY (social_account_id) REFERENCES social_accounts(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`);

    console.log('  → social_monthly_metrics');
    await q(`CREATE TABLE IF NOT EXISTS social_monthly_metrics (
      id                  INT AUTO_INCREMENT PRIMARY KEY,
      company_id          INT NOT NULL,
      report_month        VARCHAR(7) NOT NULL,
      month_label         VARCHAR(32) NOT NULL,
      fb_likes            BIGINT NOT NULL DEFAULT 0,
      insta_likes         BIGINT NOT NULL DEFAULT 0,
      fb_views            BIGINT NOT NULL DEFAULT 0,
      insta_views         BIGINT NOT NULL DEFAULT 0,
      total_posts         INT NOT NULL DEFAULT 0,
      fb_posts            INT NOT NULL DEFAULT 0,
      insta_posts         INT NOT NULL DEFAULT 0,
      youtube_posts       INT NOT NULL DEFAULT 0,
      youtube_views       BIGINT NOT NULL DEFAULT 0,
      youtube_subscribers BIGINT NOT NULL DEFAULT 0,
      insta_followers     BIGINT NOT NULL DEFAULT 0,
      fb_followers        BIGINT NOT NULL DEFAULT 0,
      last_synced_at      DATETIME NULL,
      created_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_social_monthly_company_month (company_id, report_month),
      FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`);

    console.log('  → social_sync_logs');
    await q(`CREATE TABLE IF NOT EXISTS social_sync_logs (
      id                INT AUTO_INCREMENT PRIMARY KEY,
      company_id        INT NOT NULL,
      social_account_id INT NULL,
      platform          ENUM('facebook','instagram','youtube','all') NOT NULL,
      trigger_type      ENUM('scheduled','manual','import') NOT NULL DEFAULT 'manual',
      status            ENUM('success','partial','failed') NOT NULL,
      posts_synced      INT NOT NULL DEFAULT 0,
      error_code        VARCHAR(100),
      error_message     TEXT,
      started_at        DATETIME NOT NULL,
      completed_at      DATETIME NULL,
      created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      KEY idx_social_sync_company_started (company_id, started_at),
      FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      FOREIGN KEY (social_account_id) REFERENCES social_accounts(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`);

    console.log('\n✅ Migration 002_social_media_tracking completed successfully!\n');
  } catch (error) {
    console.error('\n❌ Migration 002 failed:', error.message, '\n');
    process.exit(1);
  } finally {
    await sequelize.close();
  }
}

runMigration();
