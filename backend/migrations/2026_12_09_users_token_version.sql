-- 2026-12-09: Revogação de sessão (auditoria de segurança).
--
-- MOTIVO: o login gera um JWT que valia até 365 dias e não tinha como ser
-- cancelado. Se o token vazasse (celular perdido, link com XSS), a pessoa
-- ficava logada até expirar — mesmo trocando a senha.
--
-- ESCOPO (aditivo, só users):
--   1. token_version INT NOT NULL DEFAULT 0
--      O JWT carrega a versão ("tv"); o requireAuth compara com o banco.
--      Redefinir a senha ou "Sair de todos os aparelhos" faz +1 e todos os
--      tokens antigos param de valer na hora.
--   2. Limpa códigos de "esqueci a senha" pendentes: a partir de agora o
--      banco guarda só o hash do código, então os antigos (em texto puro)
--      não funcionariam mesmo. Eles duram 1 hora; quem estiver no meio pede
--      outro link.
--
-- COMPATIBILIDADE: tokens emitidos antes desta versão não têm "tv" e são
-- tratados como versão 0 — ninguém é deslogado no deploy.
--
-- IDEMPOTÊNCIA: coluna checa information_schema (PREPARE). Rodar 2x é seguro.
--
-- BACKUP OBRIGATÓRIO ANTES (produção, o usuário executa):
--   mysqldump -u root -p --single-transaction golf_db users \
--     > /root/backups/pre_users_token_version_$(date +%F).sql
--
-- ROLLBACK MANUAL:
--   ALTER TABLE users DROP COLUMN token_version;
--   (O código precisa ser revertido junto — o requireAuth lê essa coluna.)

-- 1. token_version
SET @exists := (SELECT COUNT(*) FROM information_schema.COLUMNS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'token_version');
SET @sql := IF(@exists = 0, 'ALTER TABLE users ADD COLUMN token_version INT NOT NULL DEFAULT 0', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 2. códigos de recuperação antigos (texto puro) deixam de valer
UPDATE users
   SET reset_password_token = NULL, reset_password_expires = NULL
 WHERE reset_password_token IS NOT NULL;
