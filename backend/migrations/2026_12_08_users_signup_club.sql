-- 2026-12-08: Clube onde o jogador se cadastrou (Super Admin).
--
-- MOTIVO: o dono quer ver no Super Admin quantos jogadores têm cadastro e em
-- qual domínio (clube) cada um se cadastrou. users é global e não guardava isso.
--
-- ESCOPO (aditivo puro, só users):
--   1. signup_club_id     INT NULL  -- clube do domínio onde o cadastro foi feito
--   2. signup_club_source ENUM('cadastro','estimado') NULL
--        'cadastro' = gravado no momento do cadastro (daqui pra frente)
--        'estimado' = preenchido por esta migration pro jogador antigo, usando o
--                     clube da PRIMEIRA atividade (treino ou inscrição em torneio)
--   3. índice idx_users_signup_club (signup_club_id)
--   4. backfill dos jogadores antigos (só onde signup_club_id IS NULL)
--
-- COMPORTAMENTO:
--   - Jogador antigo que nunca jogou fica NULL ("sem registro" no painel).
--   - Sem FK: se o clube for apagado o número fica órfão, mas o dado é só
--     informativo (mesma postura de training_participants.added_by).
--
-- IDEMPOTÊNCIA: colunas/índice checam information_schema (PREPARE); o backfill
-- só toca linhas com signup_club_id IS NULL. Rodar 2x é seguro.
--
-- BACKUP OBRIGATÓRIO ANTES (produção, o usuário executa):
--   mysqldump -u root -p --single-transaction golf_db users \
--     > /root/backups/pre_users_signup_club_$(date +%F).sql
--
-- ROLLBACK MANUAL:
--   ALTER TABLE users DROP INDEX idx_users_signup_club,
--     DROP COLUMN signup_club_id, DROP COLUMN signup_club_source;
--   (O código precisa ser revertido junto — o cadastro grava essas colunas.)

-- 1. signup_club_id
SET @exists := (SELECT COUNT(*) FROM information_schema.COLUMNS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'signup_club_id');
SET @sql := IF(@exists = 0, 'ALTER TABLE users ADD COLUMN signup_club_id INT NULL', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 2. signup_club_source
SET @exists := (SELECT COUNT(*) FROM information_schema.COLUMNS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'signup_club_source');
SET @sql := IF(@exists = 0, "ALTER TABLE users ADD COLUMN signup_club_source ENUM('cadastro','estimado') NULL", 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 3. índice
SET @exists := (SELECT COUNT(*) FROM information_schema.STATISTICS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND INDEX_NAME = 'idx_users_signup_club');
SET @sql := IF(@exists = 0, 'ALTER TABLE users ADD INDEX idx_users_signup_club (signup_club_id)', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 4. backfill: clube da primeira atividade do jogador
UPDATE users u
JOIN (
  SELECT user_id, club_id FROM (
    SELECT a.user_id, a.club_id,
           ROW_NUMBER() OVER (PARTITION BY a.user_id ORDER BY a.at, a.club_id) AS rn
      FROM (
        SELECT tp.user_id, tg.club_id, tp.joined_at AS at
          FROM training_participants tp JOIN training_groups tg ON tg.id = tp.group_id
        UNION ALL
        SELECT i.user_id, t.club_id, i.created_at AS at
          FROM inscriptions i JOIN tournaments t ON t.id = i.tournament_id
      ) a
  ) r
  WHERE r.rn = 1
) f ON f.user_id = u.id
SET u.signup_club_id = f.club_id,
    u.signup_club_source = 'estimado'
WHERE u.signup_club_id IS NULL
  AND u.role = 'PLAYER';
