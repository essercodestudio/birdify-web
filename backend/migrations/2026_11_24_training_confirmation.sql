-- 2026-11-24: Treino com confirmação (modo A · Onda 3).
--
-- MOTIVO: no Treino do dia só o marcador precisa usar o celular. Ele adiciona
-- os parceiros pelo nome; cada parceiro confirma depois, no próprio app, que
-- jogou. Só partida confirmada conta no ranking oficial, no desempenho e no
-- histórico.
--
-- ESCOPO (aditivo puro, só training_participants):
--   1. confirmation_status ENUM('confirmado','pendente','recusado') NOT NULL DEFAULT 'confirmado'
--   2. added_by            INT NULL  -- quem adicionou (NULL = entrou sozinho)
--   3. responded_at        TIMESTAMP NULL -- quando o jogador respondeu
--   4. admin_resolved_by   INT NULL  -- admin que decidiu (recusa ou prazo vencido)
--   5. admin_resolved_at   TIMESTAMP NULL
--   6. índice idx_tp_confirmation (confirmation_status)
--
-- COMPORTAMENTO:
--   - DEFAULT 'confirmado' → todas as participações que já existem continuam
--     contando exatamente como hoje. Nenhum backfill.
--   - Quem cria a sala ou entra por código/QR continua 'confirmado'.
--   - Adicionado pelo marcador entra 'pendente'; tem 48h (a partir da criação
--     do treino) pra confirmar ou recusar. Vencido o prazo, fica pendente até
--     o admin validar ou descartar.
--   - Sem FK em added_by/admin_resolved_by: se o usuário for apagado, o
--     registro histórico fica com o id órfão (mesma postura de admin_score_audit
--     com ON DELETE SET NULL não seria útil aqui; o dado é só informativo).
--
-- IDEMPOTÊNCIA: cada DDL checa information_schema antes (PREPARE dinâmico).
-- Rodar 2x é seguro.
--
-- BACKUP OBRIGATÓRIO ANTES (produção, o usuário executa):
--   mysqldump -u root -p --single-transaction golf_db training_participants \
--     > /root/backups/pre_training_confirmation_$(date +%F).sql
--
-- ROLLBACK MANUAL:
--   ALTER TABLE training_participants
--     DROP INDEX idx_tp_confirmation,
--     DROP COLUMN confirmation_status,
--     DROP COLUMN added_by,
--     DROP COLUMN responded_at,
--     DROP COLUMN admin_resolved_by,
--     DROP COLUMN admin_resolved_at;
--   (O código da Onda 3 precisa ser revertido junto — ele lê essas colunas.)

-- 1. confirmation_status
SET @exists := (SELECT COUNT(*) FROM information_schema.COLUMNS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'training_participants'
                   AND COLUMN_NAME = 'confirmation_status');
SET @sql := IF(@exists = 0,
  "ALTER TABLE training_participants ADD COLUMN confirmation_status ENUM('confirmado','pendente','recusado') NOT NULL DEFAULT 'confirmado'",
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 2. added_by
SET @exists := (SELECT COUNT(*) FROM information_schema.COLUMNS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'training_participants'
                   AND COLUMN_NAME = 'added_by');
SET @sql := IF(@exists = 0,
  'ALTER TABLE training_participants ADD COLUMN added_by INT DEFAULT NULL',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 3. responded_at
SET @exists := (SELECT COUNT(*) FROM information_schema.COLUMNS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'training_participants'
                   AND COLUMN_NAME = 'responded_at');
SET @sql := IF(@exists = 0,
  'ALTER TABLE training_participants ADD COLUMN responded_at TIMESTAMP NULL DEFAULT NULL',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 4. admin_resolved_by
SET @exists := (SELECT COUNT(*) FROM information_schema.COLUMNS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'training_participants'
                   AND COLUMN_NAME = 'admin_resolved_by');
SET @sql := IF(@exists = 0,
  'ALTER TABLE training_participants ADD COLUMN admin_resolved_by INT DEFAULT NULL',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 5. admin_resolved_at
SET @exists := (SELECT COUNT(*) FROM information_schema.COLUMNS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'training_participants'
                   AND COLUMN_NAME = 'admin_resolved_at');
SET @sql := IF(@exists = 0,
  'ALTER TABLE training_participants ADD COLUMN admin_resolved_at TIMESTAMP NULL DEFAULT NULL',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 6. índice por status (alertas do admin e filtros de ranking/desempenho)
SET @exists := (SELECT COUNT(*) FROM information_schema.STATISTICS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'training_participants'
                   AND INDEX_NAME = 'idx_tp_confirmation');
SET @sql := IF(@exists = 0,
  'ALTER TABLE training_participants ADD INDEX idx_tp_confirmation (confirmation_status)',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
