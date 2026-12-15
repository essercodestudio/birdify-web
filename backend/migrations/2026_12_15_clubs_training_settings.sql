-- 2026-12-15: Configuração do treino do dia por clube.
--
-- MOTIVO: o admin do clube escolhe, na tela Treinos, se o marcador informa o
-- handicap antes de começar a partida e quais categorias aparecem no ranking
-- do dia (ex.: footgolf não usa handicap e quer só Geral/Masculino/Feminino).
--
-- ESCOPO (aditivo puro, só clubs):
--   1. training_ask_handicap TINYINT(1) NOT NULL DEFAULT 1  -- 1 = pede (como hoje)
--   2. training_categories   JSON NULL                      -- NULL = padrão de hoje
--                                                              (Geral + 9 categorias)
--
-- COMPORTAMENTO: clube que nunca configurou continua exatamente igual.
-- O código também funciona sem a migration (colunas ausentes = padrão).
--
-- IDEMPOTÊNCIA: checa information_schema (PREPARE). Rodar 2x é seguro.
--
-- BACKUP ANTES (produção, o usuário executa):
--   mysqldump -u root -p --single-transaction golf_db clubs \
--     > /root/backups/pre_clubs_training_settings_$(date +%F).sql
--
-- ROLLBACK MANUAL:
--   ALTER TABLE clubs DROP COLUMN training_ask_handicap, DROP COLUMN training_categories;
--   (o código volta ao padrão sozinho se as colunas sumirem)

-- 1. training_ask_handicap
SET @exists := (SELECT COUNT(*) FROM information_schema.COLUMNS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'clubs' AND COLUMN_NAME = 'training_ask_handicap');
SET @sql := IF(@exists = 0, 'ALTER TABLE clubs ADD COLUMN training_ask_handicap TINYINT(1) NOT NULL DEFAULT 1', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 2. training_categories
SET @exists := (SELECT COUNT(*) FROM information_schema.COLUMNS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'clubs' AND COLUMN_NAME = 'training_categories');
SET @sql := IF(@exists = 0, 'ALTER TABLE clubs ADD COLUMN training_categories JSON NULL', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
