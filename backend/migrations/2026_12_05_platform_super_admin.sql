-- 2026-12-05: Super Admin da plataforma (fase 3).
--
-- MOTIVO: o dono do Birdify administra todos os clubes num painel próprio:
-- bloqueia clube inadimplente (com mensagem), escolhe cores e tema de cada
-- clube (só ele — o admin do clube perdeu essa função), gerencia admins dos
-- clubes e acompanha assinatura/pagamentos (controle manual, sem gateway).
--
-- ESCOPO (aditivo puro):
--   1. clubs: status, block_message, theme_mode, secondary_color, favicon_url, updated_at
--   2. platform_admins   — quem acessa o Super Admin (separado do role ADMIN)
--   3. club_billing      — plano/valor/vencimento/status de pagamento (1 linha por clube)
--   4. club_payments     — histórico de pagamentos lançados à mão
--   5. platform_audit_log — tudo que o Super Admin altera
--
-- COMPORTAMENTO:
--   - DEFAULT status='ativo' e theme_mode='dark' → todo clube existente segue
--     exatamente como hoje. Nenhum backfill.
--   - platform_admins começa VAZIA. Em produção o usuário insere a própria
--     conta depois (comando no runbook), nunca a migration.
--
-- IDEMPOTÊNCIA: colunas checam information_schema (PREPARE); tabelas usam
-- CREATE TABLE IF NOT EXISTS. Rodar 2x é seguro.
--
-- BACKUP OBRIGATÓRIO ANTES (produção, o usuário executa):
--   mysqldump -u root -p --single-transaction golf_db clubs \
--     > /root/backups/pre_platform_super_admin_$(date +%F).sql
--
-- ROLLBACK MANUAL:
--   DROP TABLE IF EXISTS platform_audit_log, club_payments, club_billing, platform_admins;
--   ALTER TABLE clubs DROP COLUMN status, DROP COLUMN block_message,
--     DROP COLUMN theme_mode, DROP COLUMN secondary_color,
--     DROP COLUMN favicon_url, DROP COLUMN updated_at;
--   (O código da fase 3 precisa ser revertido junto — ele lê essas colunas.)

-- 1. clubs.status
SET @exists := (SELECT COUNT(*) FROM information_schema.COLUMNS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'clubs' AND COLUMN_NAME = 'status');
SET @sql := IF(@exists = 0,
  "ALTER TABLE clubs ADD COLUMN status ENUM('ativo','bloqueado') NOT NULL DEFAULT 'ativo'",
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 2. clubs.block_message
SET @exists := (SELECT COUNT(*) FROM information_schema.COLUMNS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'clubs' AND COLUMN_NAME = 'block_message');
SET @sql := IF(@exists = 0,
  'ALTER TABLE clubs ADD COLUMN block_message VARCHAR(500) NULL',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 3. clubs.theme_mode
SET @exists := (SELECT COUNT(*) FROM information_schema.COLUMNS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'clubs' AND COLUMN_NAME = 'theme_mode');
SET @sql := IF(@exists = 0,
  "ALTER TABLE clubs ADD COLUMN theme_mode ENUM('dark','light','auto') NOT NULL DEFAULT 'dark'",
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 4. clubs.secondary_color
SET @exists := (SELECT COUNT(*) FROM information_schema.COLUMNS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'clubs' AND COLUMN_NAME = 'secondary_color');
SET @sql := IF(@exists = 0,
  'ALTER TABLE clubs ADD COLUMN secondary_color VARCHAR(7) NULL',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 5. clubs.favicon_url
SET @exists := (SELECT COUNT(*) FROM information_schema.COLUMNS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'clubs' AND COLUMN_NAME = 'favicon_url');
SET @sql := IF(@exists = 0,
  'ALTER TABLE clubs ADD COLUMN favicon_url VARCHAR(500) NULL',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 6. clubs.updated_at
SET @exists := (SELECT COUNT(*) FROM information_schema.COLUMNS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'clubs' AND COLUMN_NAME = 'updated_at');
SET @sql := IF(@exists = 0,
  'ALTER TABLE clubs ADD COLUMN updated_at TIMESTAMP NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 7. platform_admins
CREATE TABLE IF NOT EXISTS platform_admins (
  user_id    INT NOT NULL PRIMARY KEY,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_padmin_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- 8. club_billing (1 linha por clube; controle manual)
CREATE TABLE IF NOT EXISTS club_billing (
  club_id        INT NOT NULL PRIMARY KEY,
  plan_name      VARCHAR(80)   NULL,
  monthly_price  DECIMAL(10,2) NULL,
  contracted_at  DATE          NULL,
  next_due_date  DATE          NULL,
  payment_status ENUM('em_dia','pendente','atrasado','isento') NOT NULL DEFAULT 'em_dia',
  gateway        VARCHAR(30)   NULL,   -- futuro: 'asaas' | 'mercadopago'
  gateway_ref    VARCHAR(120)  NULL,   -- futuro: id da assinatura no gateway
  notes          VARCHAR(1000) NULL,
  updated_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_billing_club FOREIGN KEY (club_id) REFERENCES clubs(id) ON DELETE CASCADE
);

-- 9. club_payments (histórico)
CREATE TABLE IF NOT EXISTS club_payments (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  club_id         INT NOT NULL,
  reference_month CHAR(7)       NOT NULL,  -- 'AAAA-MM'
  amount          DECIMAL(10,2) NOT NULL,
  paid_at         DATE          NOT NULL,
  method          VARCHAR(40)   NULL,
  notes           VARCHAR(500)  NULL,
  created_by      INT           NULL,
  created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  KEY idx_payments_club (club_id, paid_at),
  CONSTRAINT fk_payments_club FOREIGN KEY (club_id) REFERENCES clubs(id) ON DELETE CASCADE
);

-- 10. platform_audit_log
CREATE TABLE IF NOT EXISTS platform_audit_log (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  user_id    INT          NOT NULL,
  club_id    INT          NULL,
  action     VARCHAR(60)  NOT NULL,
  details    JSON         NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  KEY idx_paudit_club (club_id, created_at)
);
