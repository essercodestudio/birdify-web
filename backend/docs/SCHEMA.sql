-- =====================================================================
-- BIRDIFY — Schema completo do sistema (referência)
-- =====================================================================
-- INFERIDO DO CÓDIGO — não é fonte da verdade em produção.
-- Fonte da verdade: `mysqldump --no-data golf_db` do banco atual.
--
-- Todas as tabelas usam IF NOT EXISTS. Seguro rodar em banco existente:
-- só cria o que faltar (não altera nem apaga o que já tem).
--
-- Colunas marcadas [INFER] são inferência pelo uso no código —
-- podem divergir em tipo/tamanho do que existe em produção real.
-- =====================================================================

SET FOREIGN_KEY_CHECKS = 0;

-- ─── 1. clubs (multi-tenant) ─────────────────────────────────────────
-- [INFER] tipos exatos das colunas antigas
CREATE TABLE IF NOT EXISTS clubs (
  id                INT AUTO_INCREMENT PRIMARY KEY,
  name              VARCHAR(150) NOT NULL,
  domain            VARCHAR(255) DEFAULT NULL,
  primary_color     VARCHAR(7)   DEFAULT '#22c55e',
  background_color  VARCHAR(7)   DEFAULT NULL,
  logo_url          VARCHAR(500) DEFAULT NULL,
  created_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  -- migration 2026_12_05_platform_super_admin (Super Admin)
  status            ENUM('ativo','bloqueado') NOT NULL DEFAULT 'ativo',
  block_message     VARCHAR(500) NULL,
  theme_mode        ENUM('dark','light','auto') NOT NULL DEFAULT 'dark',
  secondary_color   VARCHAR(7)   NULL,
  favicon_url       VARCHAR(500) NULL,
  updated_at        TIMESTAMP NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
  -- migration 2026_12_15_clubs_training_settings (config do treino do dia)
  training_ask_handicap TINYINT(1) NOT NULL DEFAULT 1,  -- 1 = marcador informa handicap antes de começar
  training_categories   JSON NULL,                     -- abas do ranking do dia; NULL = padrão
  UNIQUE KEY uk_clubs_domain (domain)
);

-- ─── 2. users ────────────────────────────────────────────────────────
-- [INFER] estrutura básica + colunas do perfil (migration 2026_07_18_user_profile)
CREATE TABLE IF NOT EXISTS users (
  id                       INT AUTO_INCREMENT PRIMARY KEY,
  name                     VARCHAR(150) NOT NULL,
  email                    VARCHAR(255) NOT NULL,
  password_hash            VARCHAR(255) NOT NULL,
  gender                   VARCHAR(20)  DEFAULT NULL,
  role                     ENUM('ADMIN','PLAYER') NOT NULL DEFAULT 'PLAYER',
  reset_password_token     VARCHAR(255) DEFAULT NULL,  -- hash SHA-256 do código (2026-12-09)
  reset_password_expires   DATETIME     DEFAULT NULL,
  profile_photo_url        VARCHAR(500) DEFAULT NULL,
  bio                      TEXT         DEFAULT NULL,
  instagram                VARCHAR(100) DEFAULT NULL,
  whatsapp                 VARCHAR(30)  DEFAULT NULL,
  motivation               TEXT         DEFAULT NULL,
  created_at               TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  -- migration 2026_12_08_users_signup_club: clube do domínio do cadastro
  signup_club_id           INT NULL,
  signup_club_source       ENUM('cadastro','estimado') NULL,
  -- migration 2026_12_09_users_token_version: revogação de sessão (JWT "tv")
  token_version            INT NOT NULL DEFAULT 0,
  UNIQUE KEY uk_users_email (email),
  KEY idx_users_signup_club (signup_club_id)
);

-- ─── 3. club_admins (vínculo user↔clube, porta fina do requireAdmin) ─
CREATE TABLE IF NOT EXISTS club_admins (
  user_id  INT NOT NULL,
  club_id  INT NOT NULL,
  PRIMARY KEY (user_id, club_id),
  CONSTRAINT fk_cadmin_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_cadmin_club FOREIGN KEY (club_id) REFERENCES clubs(id) ON DELETE CASCADE
);

-- ─── 4. courses ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS courses (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  club_id    INT NOT NULL,
  name       VARCHAR(150) NOT NULL,
  city       VARCHAR(100) DEFAULT NULL,
  state      VARCHAR(2)   DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_courses_club FOREIGN KEY (club_id) REFERENCES clubs(id) ON DELETE CASCADE,
  INDEX idx_courses_club (club_id)
);

-- ─── 5. holes (buracos do campo) ─────────────────────────────────────
-- image_path da migration 2026_07_22_hole_images
CREATE TABLE IF NOT EXISTS holes (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  course_id    INT NOT NULL,
  hole_number  INT NOT NULL,
  par          INT NOT NULL DEFAULT 4,
  yards_white  INT DEFAULT 0,
  yards_yellow INT DEFAULT 0,
  yards_blue   INT DEFAULT 0,
  yards_red    INT DEFAULT 0,
  image_path   VARCHAR(255) DEFAULT NULL,
  CONSTRAINT fk_holes_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
  UNIQUE KEY uk_holes_course_number (course_id, hole_number)
);

-- ─── 6. course_holes (legado — mantida por compat, alguns fallbacks) ─
-- [INFER] pouco usada — o código faz fallback pra ela quando `holes` não tem dados
CREATE TABLE IF NOT EXISTS course_holes (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  course_id   INT NOT NULL,
  hole_number INT NOT NULL,
  par         INT NOT NULL DEFAULT 4,
  CONSTRAINT fk_choles_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
  UNIQUE KEY uk_choles_course_number (course_id, hole_number)
);

-- ─── 7a. course_tees (tees dinâmicos por campo — Conceito B) ─────────
-- Cadastro livre pelo admin: nome + cor hex. Substitui as 4 cores
-- fixas (white/yellow/blue/red) ANTES usadas em course_tee_rules.
-- NÃO substitui holes.yards_white/_yellow/_blue/_red (Conceito A —
-- jardas visuais no scorecard), que continuam legado — dois modelos
-- convivem por decisão de escopo. Migration 2026_08_21_course_tees.
CREATE TABLE IF NOT EXISTS course_tees (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  course_id      INT NOT NULL,
  tee_name       VARCHAR(60) NOT NULL,
  color_hex      CHAR(7)     NOT NULL,
  display_order  INT NOT NULL DEFAULT 0,
  created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_ct_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
  UNIQUE KEY uk_ct_course_name (course_id, tee_name),
  INDEX idx_ct_course_order (course_id, display_order)
);

-- ─── 7b. course_tee_rules (regra "faixa de handicap → tee") ──────────
-- Configurado por campo pelo admin do clube. Alimenta a sugestão de tee
-- no lobby (torneio + treino) e potencialmente a inscrição em torneio.
-- Multi-tenant: FK cascata via courses. Sem club_id direto — filtro
-- sempre via JOIN em courses. Regras (validadas no controller, não no
-- schema): overlap dentro do mesmo (course, gender) é bloqueio; gap
-- entre faixas é warning; 'ALL' não pode coexistir com 'M'/'F' no
-- mesmo campo.
--
-- tee_color (ENUM) = legado, mantido nullable por 1 deploy pra permitir
-- rollback do backend novo. TODO: dropar em migration futura depois de
-- confirmar que nada consome mais (ver comentário no arquivo da migration
-- 2026_08_21_course_tees.sql).
--
-- tee_id → course_tees(id): coluna nova, backfilled a partir do
-- tee_color mapeado por nome PT-BR (white→'Branco', yellow→'Amarelo',
-- blue→'Azul', red→'Vermelho').
--
-- Migration original: 2026_08_21_course_tee_rules; extensão dinâmica:
-- 2026_08_21_course_tees.
CREATE TABLE IF NOT EXISTS course_tee_rules (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  course_id      INT NOT NULL,
  gender         ENUM('M','F','ALL')                          NOT NULL DEFAULT 'ALL',
  tee_color      ENUM('white','yellow','blue','red')          NULL,      -- LEGADO — dropar em migration futura
  tee_id         INT NULL,                                                -- fonte da verdade nova (course_tees)
  handicap_min   DECIMAL(4,1) NOT NULL,
  handicap_max   DECIMAL(4,1) NOT NULL,
  display_order  INT NOT NULL DEFAULT 0,
  created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_ctr_course FOREIGN KEY (course_id) REFERENCES courses(id)     ON DELETE CASCADE,
  CONSTRAINT fk_ctr_tee    FOREIGN KEY (tee_id)    REFERENCES course_tees(id) ON DELETE CASCADE,
  INDEX idx_ctr_course_gender (course_id, gender)
);

-- ─── 7c. course_yard_slot_map (mapeia tees dinâmicos → 4 colunas de jardas) ─
-- Cada linha diz "para o campo X, a coluna física <slot> da grade de jardas
-- (holes.yards_<slot>) exibe o tee dinâmico <tee_id>". Só troca RÓTULO e COR
-- exibidos — os valores numéricos ficam em holes.yards_white/yellow/blue/red
-- (intocados). Se a linha não existe pra um slot, o frontend faz fallback pro
-- nome/cor default hardcoded do slot ('Branco' pra white, 'Preto' pra yellow,
-- 'Azul' pra blue, 'Verde' pra red).
-- Limite intencional: 4 slots. Um clube que quiser N colunas espera o Bloco F.
-- Migration: 2026_08_26_course_yard_slot_map.
CREATE TABLE IF NOT EXISTS course_yard_slot_map (
  course_id  INT NOT NULL,
  slot       ENUM('white','yellow','blue','red') NOT NULL,
  tee_id     INT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (course_id, slot),
  CONSTRAINT fk_cysm_course FOREIGN KEY (course_id) REFERENCES courses(id)     ON DELETE CASCADE,
  CONSTRAINT fk_cysm_tee    FOREIGN KEY (tee_id)    REFERENCES course_tees(id) ON DELETE CASCADE,
  INDEX idx_cysm_course (course_id)
);

-- ─── 8. tournaments ──────────────────────────────────────────────────
-- total_rounds: 1 = torneio "normal" (comportamento antigo, tudo agregado);
-- 2..N = torneio multi-rodada (ex: sexta/sábado/domingo). Cada rodada tem
-- sua própria data + curso em tournament_rounds. Migration 2026_08_28.
CREATE TABLE IF NOT EXISTS tournaments (
  id                     INT AUTO_INCREMENT PRIMARY KEY,
  club_id                INT NOT NULL,
  name                   VARCHAR(200) NOT NULL,
  start_date             DATE NOT NULL,
  course_id              INT DEFAULT NULL,
  description            TEXT DEFAULT NULL,
  fee                    DECIMAL(10,2) DEFAULT NULL,
  payment_info           VARCHAR(500)  DEFAULT NULL,
  pix_key_type           VARCHAR(30)   DEFAULT NULL,
  whatsapp_contact       VARCHAR(30)   DEFAULT NULL,
  registration_deadline  DATE          DEFAULT NULL,
  status                 VARCHAR(30)   NOT NULL DEFAULT 'OPEN',
  format                 ENUM('shotgun','tee_time') NOT NULL DEFAULT 'shotgun',
  total_rounds           TINYINT UNSIGNED NOT NULL DEFAULT 1,
  -- scoring_type: adicionado em 2026_08_31 (Onda A · Pontuação por Resultado).
  -- 'strokes' (default) = ranking por tacadas brutas (comportamento histórico).
  -- 'result_points' = ranking por soma de pontos configurados em tournament_result_points
  --                   (Birdie=3, Par=2, Bogey=1, etc — config por torneio, gross puro sem handicap).
  -- Torneios existentes recebem 'strokes' via default sem alterar comportamento.
  scoring_type           ENUM('strokes','result_points') NOT NULL DEFAULT 'strokes',
  -- modality: adicionado em 2026_09_01 (Onda B · Bloco 3). Ortogonal a scoring_type.
  -- 'individual' (default) = 1 jogador por scorecard (comportamento histórico).
  -- 'doubles' = 2 jogadores compartilham 1 scorecard e 1 resultado por buraco.
  -- Combina com qualquer scoring_type (strokes ou result_points).
  modality               ENUM('individual','doubles') NOT NULL DEFAULT 'individual',
  -- ask_handicap: adicionado em 2026_09_09 (Fase 2 · Mudança 2). Toggle "pedir
  -- handicap ao entrar no grupo". Default 1 = comportamento historico (modal
  -- de handicap abre em JoinGame.js). 0 = pula modal, entra direto no Scorecard,
  -- Leaderboard/Scorecard escondem Net. Combina com qualquer scoring_type +
  -- modality — result_points ja ignora handicap pro ranking; doubles com
  -- ask_handicap=0 pula o modal de handicap por dupla.
  ask_handicap           TINYINT(1) NOT NULL DEFAULT 1,
  -- cover_image_path/event_summary/*_content: adicionados em 2026_09_12
  -- (Onda C · Fase C.5) para a tela rica de detalhe do torneio do jogador.
  -- Path relativo (/uploads/tournaments/{clubId}/{id}.ext) — mesmo padrao
  -- dos sponsors. event_summary e' o "Sobre o evento" curto (cartao); os
  -- *_content sao textos livres exibidos em secoes expansiveis. Todos
  -- opcionais — torneios legados ficam com todos NULL e as secoes vazias
  -- somem da UI (fallback documentado na Fase C.6).
  cover_image_path       VARCHAR(500)  DEFAULT NULL,
  event_summary          VARCHAR(500)  DEFAULT NULL,
  info_content           TEXT          DEFAULT NULL,
  schedule_content       TEXT          DEFAULT NULL,
  prizes_content         TEXT          DEFAULT NULL,
  rules_content          TEXT          DEFAULT NULL,
  categories             TEXT          DEFAULT NULL,
  created_at             TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_tourn_club   FOREIGN KEY (club_id)   REFERENCES clubs(id)   ON DELETE CASCADE,
  CONSTRAINT fk_tourn_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE SET NULL,
  INDEX idx_tourn_club (club_id),
  INDEX idx_tourn_status (status)
);

-- ─── 8b. tournament_rounds (multi-rodada — 1..N linhas por torneio) ──
-- Cada rodada tem sua data + curso. Torneios com total_rounds=1 têm exatamente
-- 1 linha aqui (round_number=1) — o backfill da migration 2026_08_28 cria isso
-- pros torneios existentes usando (start_date, course_id) do próprio torneio.
-- FK do curso é RESTRICT: proteger contra apagar curso amarrado a rodada.
CREATE TABLE IF NOT EXISTS tournament_rounds (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  tournament_id INT NOT NULL,
  round_number  TINYINT UNSIGNED NOT NULL,
  round_date    DATETIME NOT NULL,
  course_id     INT NOT NULL,
  created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_tr_tourn  FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE,
  CONSTRAINT fk_tr_course FOREIGN KEY (course_id)     REFERENCES courses(id)     ON DELETE RESTRICT,
  UNIQUE KEY uk_tr_num (tournament_id, round_number),
  INDEX idx_tr_tourn (tournament_id, round_number)
);

-- ─── 8c. tournament_duplas / tournament_dupla_players / group_duplas ──
-- Onda B (2026_09_01 · Bloco 3). Só relevante em tournaments.modality='doubles'.
-- Se admin trocar modality='doubles' -> 'individual', linhas ficam órfãs mas
-- backend ignora — não há CHECK cross-table (MySQL suporta mal).
-- dupla_name: nome livre digitado pelo admin ("João e Pedro"). handicap:
-- combinado, confirmado no lobby. Sem enforcement de "1 user em só 1 dupla
-- por torneio" via constraint (violaria BCNF); enforcement no controller.
CREATE TABLE IF NOT EXISTS tournament_duplas (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  tournament_id  INT NOT NULL,
  dupla_name     VARCHAR(100) NOT NULL,
  handicap       DECIMAL(4,1) NULL,
  created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_td_tourn FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE,
  INDEX idx_td_tourn (tournament_id)
);

CREATE TABLE IF NOT EXISTS tournament_dupla_players (
  dupla_id  INT NOT NULL,
  user_id   INT NOT NULL,
  PRIMARY KEY (dupla_id, user_id),
  CONSTRAINT fk_tdp_dupla FOREIGN KEY (dupla_id) REFERENCES tournament_duplas(id) ON DELETE CASCADE,
  CONSTRAINT fk_tdp_user  FOREIGN KEY (user_id)  REFERENCES users(id)             ON DELETE CASCADE,
  INDEX idx_tdp_user (user_id)
);

-- group_duplas: espelho de group_players pra duplas. Handicap por dupla POR
-- grupo (mesmo padrão do individual — re-declarado por rodada, Bloco D).
CREATE TABLE IF NOT EXISTS group_duplas (
  group_id  INT NOT NULL,
  dupla_id  INT NOT NULL,
  handicap  DECIMAL(4,1) NULL,
  PRIMARY KEY (group_id, dupla_id),
  CONSTRAINT fk_gd_group FOREIGN KEY (group_id) REFERENCES tournament_groups(id) ON DELETE CASCADE,
  CONSTRAINT fk_gd_dupla FOREIGN KEY (dupla_id) REFERENCES tournament_duplas(id) ON DELETE CASCADE,
  INDEX idx_gd_dupla (dupla_id)
);

-- ─── 9. tournament_categories ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS tournament_categories (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  tournament_id INT NOT NULL,
  name          VARCHAR(100) NOT NULL,
  CONSTRAINT fk_tcat_tourn FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE,
  INDEX idx_tcat_tourn (tournament_id)
);

-- ─── 10. tournament_groups (grupos/mesas de jogo do torneio) ─────────
-- round_number: adicionado em 2026_08_28 (tarde, Item 4 · commit 1). Desacopla
-- grupos por rodada — um grupo pertence a UMA rodada especifica. Torneios
-- single-round tem tudo em round=1 (default). Multi-rodada (Opção B) permite
-- reagrupamento entre rodadas (re-seeding).
--
-- uk_tgroup_round_name: bloqueia admin criar "Flight 1" duas vezes na mesma
-- rodada, mas permite "Flight 1" repetido entre rodadas diferentes.
CREATE TABLE IF NOT EXISTS tournament_groups (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  tournament_id  INT NOT NULL,
  round_number   TINYINT UNSIGNED NOT NULL DEFAULT 1,
  group_name     VARCHAR(100) DEFAULT NULL,
  access_code    VARCHAR(20)  NOT NULL,
  starting_hole  INT NOT NULL DEFAULT 1,
  tee_time       TIME DEFAULT NULL,
  created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_tgroup_tourn FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE,
  UNIQUE KEY uk_tgroup_code (access_code),
  UNIQUE KEY uk_tgroup_round_name (tournament_id, round_number, group_name),
  INDEX idx_tgroup_round (tournament_id, round_number)
);

-- ─── 11. group_players (jogadores de cada grupo do torneio) ──────────
CREATE TABLE IF NOT EXISTS group_players (
  group_id  INT NOT NULL,
  user_id   INT NOT NULL,
  handicap  DECIMAL(4,1) DEFAULT NULL,
  PRIMARY KEY (group_id, user_id),
  CONSTRAINT fk_gp_group FOREIGN KEY (group_id) REFERENCES tournament_groups(id) ON DELETE CASCADE,
  CONSTRAINT fk_gp_user  FOREIGN KEY (user_id)  REFERENCES users(id)             ON DELETE CASCADE
);

-- ─── 11b. tournament_scorecard_signatures (cartão oficial assinado) ──
-- Grava a assinatura do cartão do torneio: quem assinou, quando. Antes o "Assinar
-- Cartão" era só UI (limpava localStorage). Migration 2026_08_13.
-- invalidated_at/invalidated_reason: adicionados em 2026_08_17 pra marcar quando
-- o admin ajusta score depois da assinatura — a linha NÃO é apagada, mantém o
-- histórico "foi assinado uma vez com esses valores" + evidência da invalidação.
-- round_number: adicionado em 2026_08_28 pra suportar torneio multi-rodada
-- (cada rodada tem sua própria assinatura). idx_sig_tourn foi criado no mesmo
-- deploy pra sustentar fk_sig_tourn depois do drop do uk_sig antigo.
-- dupla_id: adicionado em 2026_09_01 (Onda B). Torneio doubles: qualquer
-- jogador da dupla assina em nome dela — a assinatura carrega dupla_id
-- (user_id continua no INSERT pra rastrear QUEM apertou o botão).
CREATE TABLE IF NOT EXISTS tournament_scorecard_signatures (
  id                  INT AUTO_INCREMENT PRIMARY KEY,
  tournament_id       INT NOT NULL,
  group_id            INT NOT NULL,
  user_id             INT NOT NULL,
  dupla_id            INT NULL,
  round_number        TINYINT UNSIGNED NOT NULL DEFAULT 1,
  signed_at           TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  invalidated_at      TIMESTAMP    NULL,
  invalidated_reason  VARCHAR(500) NULL,
  UNIQUE KEY uk_sig (tournament_id, group_id, user_id, round_number),
  INDEX idx_sig_tourn (tournament_id),
  CONSTRAINT fk_sig_tourn FOREIGN KEY (tournament_id) REFERENCES tournaments(id)       ON DELETE CASCADE,
  CONSTRAINT fk_sig_group FOREIGN KEY (group_id)      REFERENCES tournament_groups(id) ON DELETE CASCADE,
  CONSTRAINT fk_sig_user  FOREIGN KEY (user_id)       REFERENCES users(id)             ON DELETE CASCADE,
  CONSTRAINT fk_sig_dupla FOREIGN KEY (dupla_id)      REFERENCES tournament_duplas(id) ON DELETE CASCADE
);

-- ─── 11c. admin_score_audit (rastro de correção manual do admin) ─────
-- Cada PUT em /admin/scores/{tournament|training} grava aqui, dentro de uma
-- transação com o próprio upsert do score. Reason é obrigatório (5-255 chars)
-- e serve pra prestação de contas no comitê de regras/CBG. Migration 2026_08_17.
-- FKs pra users/tournaments/training_groups usam SET NULL: a auditoria
-- sobrevive à deleção do alvo (é prova histórica, não pode desaparecer
-- junto com o dado que auditou). Só club_id CASCADE — off-boarding
-- do clube inteiro leva os audits dele.
-- round_number: adicionado em 2026_08_28, NULLABLE (NULL = torneio 1-rodada
-- legado ou treino, onde a coluna não se aplica).
-- previous_result_kind / new_result_kind: adicionados em 2026_08_31 (Onda A).
--   NULL em audits antigos e em torneios strokes; preenchido só quando admin
--   edita resultado em torneio result_points.
-- target_dupla_id: adicionado em 2026_08_31 (aditivo pra Onda B — Duplas).
--   NULL em audits de torneio individual (99% dos casos); preenchido só em
--   torneios modality='doubles'. FK adicionada em 2026_09_01 (Onda B · Bloco 3)
--   com ON DELETE SET NULL, mesmo padrão dos demais FKs de audit.
CREATE TABLE IF NOT EXISTS admin_score_audit (
  id                    INT AUTO_INCREMENT PRIMARY KEY,
  club_id               INT NOT NULL,
  admin_user_id         INT DEFAULT NULL,
  context               ENUM('tournament','training') NOT NULL,
  tournament_id         INT DEFAULT NULL,
  training_group_id     INT DEFAULT NULL,
  target_user_id        INT DEFAULT NULL,
  target_dupla_id       INT DEFAULT NULL,
  hole_number           INT NOT NULL,
  round_number          TINYINT UNSIGNED NULL,
  previous_strokes      INT DEFAULT NULL,
  previous_result_kind  ENUM('hio','albatross','eagle','birdie','par','bogey','double_bogey','triple_bogey') NULL,
  new_strokes           INT DEFAULT NULL,
  new_result_kind       ENUM('hio','albatross','eagle','birdie','par','bogey','double_bogey','triple_bogey') NULL,
  action                ENUM('insert','update','delete') NOT NULL,
  reason                VARCHAR(255) NOT NULL,
  created_at            TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_asa_club   FOREIGN KEY (club_id)           REFERENCES clubs(id)             ON DELETE CASCADE,
  CONSTRAINT fk_asa_admin  FOREIGN KEY (admin_user_id)     REFERENCES users(id)             ON DELETE SET NULL,
  CONSTRAINT fk_asa_target FOREIGN KEY (target_user_id)    REFERENCES users(id)             ON DELETE SET NULL,
  CONSTRAINT fk_asa_tourn        FOREIGN KEY (tournament_id)     REFERENCES tournaments(id)       ON DELETE SET NULL,
  CONSTRAINT fk_asa_tgroup       FOREIGN KEY (training_group_id) REFERENCES training_groups(id)   ON DELETE SET NULL,
  CONSTRAINT fk_asa_target_dupla FOREIGN KEY (target_dupla_id)   REFERENCES tournament_duplas(id) ON DELETE SET NULL,
  INDEX idx_asa_club_created (club_id, created_at),
  INDEX idx_asa_tournament   (tournament_id, created_at),
  INDEX idx_asa_training     (training_group_id, created_at)
);

-- ─── 12. tournament_sponsors ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS tournament_sponsors (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  tournament_id  INT NOT NULL,
  name           VARCHAR(150) NOT NULL,
  image_url      VARCHAR(500) DEFAULT NULL,
  CONSTRAINT fk_tspon_tourn FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE,
  INDEX idx_tspon_tourn (tournament_id)
);

-- ─── 13. inscriptions (inscrição do jogador no torneio) ──────────────
CREATE TABLE IF NOT EXISTS inscriptions (
  id               INT AUTO_INCREMENT PRIMARY KEY,
  tournament_id    INT NOT NULL,
  user_id          INT NOT NULL,
  category_id      INT DEFAULT NULL,
  status           ENUM('PENDING','APPROVED','REJECTED') NOT NULL DEFAULT 'PENDING',
  manual_position  INT DEFAULT NULL,
  created_at       TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_ins_tourn FOREIGN KEY (tournament_id) REFERENCES tournaments(id)          ON DELETE CASCADE,
  CONSTRAINT fk_ins_user  FOREIGN KEY (user_id)       REFERENCES users(id)                ON DELETE CASCADE,
  CONSTRAINT fk_ins_cat   FOREIGN KEY (category_id)   REFERENCES tournament_categories(id) ON DELETE SET NULL,
  UNIQUE KEY uk_ins (tournament_id, user_id),
  INDEX idx_ins_tourn (tournament_id, status)
);

-- ─── 14. scores (tacadas no torneio) ─────────────────────────────────
-- round_number identifica a rodada (1..N). Default 1 pra torneios single-round
-- (histórico e novos). O UNIQUE inclui round_number pra permitir mesmo
-- (user, tournament, hole) em rodadas diferentes num torneio multi-round.
-- Migration 2026_08_28 também DROPOU um índice legado unique_score que não
-- estava no SCHEMA.sql e bloqueava multi-rodada.
-- result_kind: adicionado em 2026_08_31 (Onda A). NULL em torneios strokes;
-- preenchido só em torneios scoring_type='result_points'. strokes continua
-- NOT NULL — em modo result_points, guarda o valor DERIVADO do resultado + par
-- (HiO=1, Alb=par-3, Eagle=par-2, Birdie=par-1, Par=par, Bogey=par+1, etc)
-- pra preservar Meu Desempenho, exportação Excel e demais leitores de strokes.
-- user_id + dupla_id (Onda B, 2026_09_01): dono XOR — user_id preenchido em
-- torneios modality='individual', dupla_id em modality='doubles'. Enforcement
-- de exclusividade no controller (evita CHECK cross-cell).
-- entity_ref: coluna REAL INT NOT NULL preenchida pelo backend em cada INSERT
-- (=user_id em torneio individual, =-dupla_id em doubles). Namespaces
-- user_id (positivo) e -dupla_id (negativo) nao colidem. Necessaria porque:
--   (a) UNIQUE 5-col (tid, uid, dupla, hole, round) NAO rejeita duplicatas
--       quando user_id eh NULL (MySQL trata NULL como distinto).
--   (b) Coluna GENERATED STORED sobre user_id/dupla_id nao pode ser indexada
--       porque MySQL proibe UNIQUE em generated col cujas bases sao FK CASCADE.
-- Solucao pratica: coluna real mantida pelo controller. uk_score_v2 (4-col
-- via entity_ref) substitui o uk_score legado.
CREATE TABLE IF NOT EXISTS scores (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  tournament_id INT NOT NULL,
  user_id       INT NULL,
  dupla_id      INT NULL,
  entity_ref    INT NOT NULL,
  hole_number   INT NOT NULL,
  round_number  TINYINT UNSIGNED NOT NULL DEFAULT 1,
  strokes       INT NOT NULL,
  result_kind   ENUM('hio','albatross','eagle','birdie','par','bogey','double_bogey','triple_bogey') NULL,
  created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_scores_tourn FOREIGN KEY (tournament_id) REFERENCES tournaments(id)     ON DELETE CASCADE,
  CONSTRAINT fk_scores_user  FOREIGN KEY (user_id)       REFERENCES users(id)           ON DELETE CASCADE,
  CONSTRAINT fk_scores_dupla FOREIGN KEY (dupla_id)      REFERENCES tournament_duplas(id) ON DELETE CASCADE,
  UNIQUE KEY uk_score_v2 (tournament_id, entity_ref, hole_number, round_number),
  INDEX idx_scores_tourn (tournament_id),
  INDEX idx_scores_round (tournament_id, round_number),
  INDEX idx_scores_user  (user_id),
  INDEX idx_scores_dupla (dupla_id)
);

-- ─── 14b. tournament_result_points (config de pontos por resultado) ──
-- Só relevante quando tournaments.scoring_type = 'result_points'. Se o admin
-- trocar o torneio de volta pra 'strokes', as linhas ficam órfãs mas o backend
-- ignora — não há CHECK cross-table forçando consistência (MySQL suporta mal).
-- PK composta garante 1 valor por (torneio, resultado). ON DELETE CASCADE
-- limpa a config junto com o torneio. Migration 2026_08_31 (Onda A · Commit 1).
-- enabled: adicionado em 2026_09_01 (Bloco 2 · Commit 2.1). Default 1 preserva
-- torneios existentes com todos os 8 kinds ativos. Backend rejeita saveScore
-- de kind com enabled=0; scores antigos daquele kind continuam contando pontos
-- normalmente (leaderboard só olha points, não enabled).
CREATE TABLE IF NOT EXISTS tournament_result_points (
  tournament_id  INT NOT NULL,
  result_kind    ENUM('hio','albatross','eagle','birdie','par','bogey','double_bogey','triple_bogey') NOT NULL,
  points         INT NOT NULL,
  enabled        TINYINT(1) NOT NULL DEFAULT 1,
  created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (tournament_id, result_kind),
  CONSTRAINT fk_trp_tourn FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE
);

-- ═════════════════════════════════════════════════════════════════════
-- MÓDULO TREINO DO DIA
-- ═════════════════════════════════════════════════════════════════════

-- ─── 15. training_groups ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS training_groups (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  club_id        INT NOT NULL,
  creator_id     INT NOT NULL,
  course_id      INT NOT NULL,
  group_name     VARCHAR(100) DEFAULT NULL,
  access_code    VARCHAR(20)  NOT NULL,
  starting_hole  INT NOT NULL DEFAULT 1,
  status         ENUM('aguardando','ativo','finalizado','cancelado') NOT NULL DEFAULT 'aguardando',
  created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_tg_club    FOREIGN KEY (club_id)    REFERENCES clubs(id)    ON DELETE CASCADE,
  CONSTRAINT fk_tg_creator FOREIGN KEY (creator_id) REFERENCES users(id)    ON DELETE CASCADE,
  CONSTRAINT fk_tg_course  FOREIGN KEY (course_id)  REFERENCES courses(id)  ON DELETE CASCADE,
  UNIQUE KEY uk_tg_code (access_code),
  INDEX idx_tg_status (status)
);

-- ─── 16. training_participants ───────────────────────────────────────
-- handicap DECIMAL(4,1) via migration 2026_07_18_training_handicap_decimal
-- confirmação (2026_11_24_training_confirmation): marcador adiciona o
-- parceiro como 'pendente'; o parceiro confirma/recusa em até 48h; vencido,
-- o admin decide (admin_resolved_*). Só 'confirmado' conta no ranking oficial,
-- desempenho e histórico. Default 'confirmado' preserva as linhas antigas.
CREATE TABLE IF NOT EXISTS training_participants (
  group_id  INT NOT NULL,
  user_id   INT NOT NULL,
  handicap  DECIMAL(4,1) DEFAULT NULL,
  joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  confirmation_status ENUM('confirmado','pendente','recusado') NOT NULL DEFAULT 'confirmado',
  added_by          INT DEFAULT NULL,
  responded_at      TIMESTAMP NULL DEFAULT NULL,
  admin_resolved_by INT DEFAULT NULL,
  admin_resolved_at TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (group_id, user_id),
  INDEX idx_tp_confirmation (confirmation_status),
  CONSTRAINT fk_tp_group FOREIGN KEY (group_id) REFERENCES training_groups(id) ON DELETE CASCADE,
  CONSTRAINT fk_tp_user  FOREIGN KEY (user_id)  REFERENCES users(id)           ON DELETE CASCADE
);

-- ─── 17. training_scores (UPSERT atômico) ────────────────────────────
CREATE TABLE IF NOT EXISTS training_scores (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  group_id     INT NOT NULL,
  user_id      INT NOT NULL,
  hole_number  INT NOT NULL,
  strokes      INT NOT NULL,
  created_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_ts_group FOREIGN KEY (group_id) REFERENCES training_groups(id) ON DELETE CASCADE,
  CONSTRAINT fk_ts_user  FOREIGN KEY (user_id)  REFERENCES users(id)           ON DELETE CASCADE,
  UNIQUE KEY uq_training_score (group_id, user_id, hole_number)
);

-- ═════════════════════════════════════════════════════════════════════
-- MÓDULO TEE TIMES (2026_07_06)
-- ═════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS club_tee_settings (
  id                       INT AUTO_INCREMENT PRIMARY KEY,
  club_id                  INT NOT NULL UNIQUE,
  interval_minutes         INT NOT NULL DEFAULT 10,
  max_players_per_slot     INT NOT NULL DEFAULT 4,
  opening_time             TIME NOT NULL DEFAULT '07:00:00',
  closing_time             TIME NOT NULL DEFAULT '17:00:00',
  active_days              VARCHAR(20) NOT NULL DEFAULT '0,1,2,3,4,5,6',
  min_advance_hours        INT NOT NULL DEFAULT 24,
  max_advance_days         INT NOT NULL DEFAULT 14,
  cancellation_hours       INT NOT NULL DEFAULT 12,
  auto_confirm             TINYINT(1) NOT NULL DEFAULT 0,
  is_paid                  TINYINT(1) NOT NULL DEFAULT 0,
  fee_value                DECIMAL(10,2) DEFAULT NULL,
  pix_key                  VARCHAR(200) DEFAULT NULL,
  pix_key_type             VARCHAR(30)  DEFAULT NULL,
  whatsapp_number          VARCHAR(30)  DEFAULT NULL,
  instructions             TEXT         DEFAULT NULL,
  active                   TINYINT(1) NOT NULL DEFAULT 1,
  created_at               TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at               TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_tsettings_club FOREIGN KEY (club_id) REFERENCES clubs(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS tee_bookings (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  club_id        INT NOT NULL,
  course_id      INT NOT NULL,
  user_id        INT NOT NULL,
  booking_date   DATE NOT NULL,
  booking_time   TIME NOT NULL,
  players_count  INT NOT NULL DEFAULT 1,
  status         ENUM('pending','confirmed','canceled','no_show') NOT NULL DEFAULT 'pending',
  notes          VARCHAR(500) DEFAULT NULL,
  created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_booking_club   FOREIGN KEY (club_id)   REFERENCES clubs(id)   ON DELETE CASCADE,
  CONSTRAINT fk_booking_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
  CONSTRAINT fk_booking_user   FOREIGN KEY (user_id)   REFERENCES users(id)   ON DELETE CASCADE,
  INDEX idx_booking_lookup (club_id, booking_date, booking_time, status),
  INDEX idx_booking_user   (user_id, booking_date, status)
);

-- ═════════════════════════════════════════════════════════════════════
-- MÓDULO CIRCUITOS + PATROCINADORES (2026_07_22)
-- ═════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS sponsors (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  club_id    INT NOT NULL,
  name       VARCHAR(150) NOT NULL,
  logo_url   VARCHAR(500) DEFAULT NULL,
  link_url   VARCHAR(500) DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_sponsors_club FOREIGN KEY (club_id) REFERENCES clubs(id) ON DELETE CASCADE,
  INDEX idx_sponsors_club (club_id)
);

CREATE TABLE IF NOT EXISTS circuits (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  club_id       INT NOT NULL,
  name          VARCHAR(150) NOT NULL,
  description   TEXT DEFAULT NULL,
  total_stages  INT NOT NULL DEFAULT 1,
  num_discards  INT NOT NULL DEFAULT 0,
  created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_circuits_club FOREIGN KEY (club_id) REFERENCES clubs(id) ON DELETE CASCADE,
  INDEX idx_circuits_club (club_id)
);

CREATE TABLE IF NOT EXISTS circuit_stages (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  circuit_id    INT NOT NULL,
  tournament_id INT NOT NULL,
  stage_number  INT NOT NULL,
  created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_cstage_circuit    FOREIGN KEY (circuit_id)    REFERENCES circuits(id)    ON DELETE CASCADE,
  CONSTRAINT fk_cstage_tournament FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE,
  UNIQUE KEY uk_cstage_number (circuit_id, stage_number),
  UNIQUE KEY uk_cstage_tourn  (circuit_id, tournament_id)
);

CREATE TABLE IF NOT EXISTS circuit_point_rules (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  circuit_id INT NOT NULL,
  position   INT NOT NULL,
  points     DECIMAL(6,2) NOT NULL,
  CONSTRAINT fk_crules_circuit FOREIGN KEY (circuit_id) REFERENCES circuits(id) ON DELETE CASCADE,
  UNIQUE KEY uk_crules_pos (circuit_id, position)
);

CREATE TABLE IF NOT EXISTS circuit_sponsors (
  circuit_id     INT NOT NULL,
  sponsor_id     INT NOT NULL,
  display_order  INT NOT NULL DEFAULT 0,
  PRIMARY KEY (circuit_id, sponsor_id),
  CONSTRAINT fk_csponsor_circuit FOREIGN KEY (circuit_id) REFERENCES circuits(id) ON DELETE CASCADE,
  CONSTRAINT fk_csponsor_sponsor FOREIGN KEY (sponsor_id) REFERENCES sponsors(id) ON DELETE CASCADE
);

SET FOREIGN_KEY_CHECKS = 1;

-- =====================================================================
-- FIM DO SCHEMA
-- =====================================================================
-- Total: 25 tabelas (17 antigas + 2 tee times + 2 handicap + 5 circuits/sponsors + 2 tee rules/tees)
-- Legado não incluído: training_tables, training_kicks (não usadas no código atual)
-- =====================================================================


-- ─── Super Admin da plataforma (migration 2026_12_05_platform_super_admin) ─
-- Quem acessa /api/platform. Separado do role ADMIN e de club_admins.
CREATE TABLE IF NOT EXISTS platform_admins (
  user_id    INT NOT NULL PRIMARY KEY,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_padmin_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Assinatura do clube (1 linha por clube; controle manual, sem gateway ainda).
CREATE TABLE IF NOT EXISTS club_billing (
  club_id        INT NOT NULL PRIMARY KEY,
  plan_name      VARCHAR(80)   NULL,
  monthly_price  DECIMAL(10,2) NULL,
  contracted_at  DATE          NULL,
  next_due_date  DATE          NULL,
  payment_status ENUM('em_dia','pendente','atrasado','isento') NOT NULL DEFAULT 'em_dia',
  gateway        VARCHAR(30)   NULL,
  gateway_ref    VARCHAR(120)  NULL,
  notes          VARCHAR(1000) NULL,
  updated_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_billing_club FOREIGN KEY (club_id) REFERENCES clubs(id) ON DELETE CASCADE
);

-- Histórico de pagamentos do clube (lançados à mão pelo Super Admin).
CREATE TABLE IF NOT EXISTS club_payments (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  club_id         INT NOT NULL,
  reference_month CHAR(7)       NOT NULL,
  amount          DECIMAL(10,2) NOT NULL,
  paid_at         DATE          NOT NULL,
  method          VARCHAR(40)   NULL,
  notes           VARCHAR(500)  NULL,
  created_by      INT           NULL,
  created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  KEY idx_payments_club (club_id, paid_at),
  CONSTRAINT fk_payments_club FOREIGN KEY (club_id) REFERENCES clubs(id) ON DELETE CASCADE
);

-- Tudo que o Super Admin altera.
CREATE TABLE IF NOT EXISTS platform_audit_log (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  user_id    INT          NOT NULL,
  club_id    INT          NULL,
  action     VARCHAR(60)  NOT NULL,
  details    JSON         NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  KEY idx_paudit_club (club_id, created_at)
);
