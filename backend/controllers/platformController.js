// backend/controllers/platformController.js
// Super Admin da plataforma (fase 3, 2026-12-05). Rotas /api/platform/*,
// protegidas por requirePlatformAdmin. Diferente do resto do backend, aqui o
// escopo NÃO é req.club: o dono do Birdify enxerga e altera todos os clubes.
// Toda alteração grava em platform_audit_log.
const db = require("../db");
const { passwordError } = require("../utils/passwordPolicy");
const bcrypt = require("bcryptjs");

const DEFAULT_CLUB_ID = 1; // "Birdify" — clube padrão do domínio raiz; nunca bloqueia
const isHex = (s) => typeof s === "string" && /^#([0-9a-fA-F]{6})$/.test(s);
const isSafeUrl = (s) => typeof s === "string" && (s === "" || /^(https?:\/\/|\/)/.test(s));
const isDomain = (s) => typeof s === "string" && /^(?=.{3,253}$)([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(s);
const isEmail = (s) => typeof s === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
const THEME_MODES = ["dark", "light", "auto"];
const PAY_STATUS = ["em_dia", "pendente", "atrasado", "isento"];

async function audit(req, clubId, action, details) {
  try {
    await db.query(
      "INSERT INTO platform_audit_log (user_id, club_id, action, details) VALUES (?, ?, ?, ?)",
      [req.user.id, clubId || null, action, details ? JSON.stringify(details) : null]
    );
  } catch (err) {
    console.error("Falha ao gravar auditoria da plataforma:", err.message);
  }
}

const clubId = (req) => {
  const id = parseInt(req.params.id, 10);
  return Number.isInteger(id) && id > 0 ? id : null;
};

// Inadimplente = marcado como atrasado, ou vencimento já passou (exceto isento).
const OVERDUE_SQL = `(b.payment_status = 'atrasado' OR (b.payment_status <> 'isento' AND b.next_due_date IS NOT NULL AND b.next_due_date < CURDATE()))`;

// Jogadores de um clube = quem jogou treino ou se inscreveu em torneio dele.
// (Ainda não existe vínculo formal jogador↔clube.)
const PLAYERS_BY_CLUB_SQL = `
  SELECT club_id, COUNT(DISTINCT user_id) AS n FROM (
    SELECT t.club_id, i.user_id FROM inscriptions i JOIN tournaments t ON t.id = i.tournament_id
    UNION
    SELECT tg.club_id, tp.user_id FROM training_participants tp JOIN training_groups tg ON tg.id = tp.group_id
  ) x GROUP BY club_id`;

// GET /api/platform/overview
exports.getOverview = async (req, res) => {
  try {
    const [[clubs]] = await db.query(
      `SELECT COUNT(*) AS total,
              SUM(status = 'ativo') AS ativos,
              SUM(status = 'bloqueado') AS bloqueados
         FROM clubs`
    );
    const [[players]] = await db.query(
      `SELECT COUNT(*) AS n,
              SUM(created_at >= NOW() - INTERVAL 30 DAY) AS novos_30d
         FROM users WHERE role = 'PLAYER'`
    );
    const [[active]] = await db.query(
      `SELECT COUNT(DISTINCT user_id) AS n FROM (
         SELECT tp.user_id FROM training_participants tp JOIN training_groups tg ON tg.id = tp.group_id
          WHERE tg.created_at >= NOW() - INTERVAL 30 DAY
         UNION
         SELECT i.user_id FROM inscriptions i JOIN tournaments t ON t.id = i.tournament_id
          WHERE t.start_date >= CURDATE() - INTERVAL 30 DAY
       ) x`
    );
    const [[trainings]] = await db.query(
      "SELECT COUNT(*) AS n FROM training_groups WHERE created_at >= NOW() - INTERVAL 30 DAY"
    );
    const [[money]] = await db.query(
      `SELECT COALESCE(SUM(CASE WHEN c.status = 'ativo' AND b.payment_status <> 'isento' THEN b.monthly_price END), 0) AS mrr,
              COALESCE(SUM(${OVERDUE_SQL}), 0) AS inadimplentes
         FROM clubs c LEFT JOIN club_billing b ON b.club_id = c.id`
    );
    res.json({
      clubs: { total: Number(clubs.total) || 0, ativos: Number(clubs.ativos) || 0, bloqueados: Number(clubs.bloqueados) || 0 },
      players_total: Number(players.n) || 0,
      players_new_30d: Number(players.novos_30d) || 0,
      players_active_30d: Number(active.n) || 0,
      trainings_30d: Number(trainings.n) || 0,
      mrr: Number(money.mrr) || 0,
      inadimplentes: Number(money.inadimplentes) || 0,
    });
  } catch (err) {
    console.error("Erro em GET /platform/overview:", err);
    res.status(500).json({ error: "Erro interno no servidor." });
  }
};

// GET /api/platform/clubs
exports.listClubs = async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT c.id, c.name, c.domain, c.status, c.block_message, c.primary_color, c.theme_mode,
              c.logo_url, c.created_at,
              b.plan_name, b.monthly_price, b.next_due_date, b.payment_status,
              ${OVERDUE_SQL} AS overdue
         FROM clubs c LEFT JOIN club_billing b ON b.club_id = c.id
        ORDER BY c.name ASC`
    );
    const [players] = await db.query(PLAYERS_BY_CLUB_SQL);
    const [admins] = await db.query("SELECT club_id, COUNT(*) AS n FROM club_admins GROUP BY club_id");
    const [signups] = await db.query(
      `SELECT signup_club_id AS club_id, COUNT(*) AS n FROM users
        WHERE role = 'PLAYER' AND signup_club_id IS NOT NULL GROUP BY signup_club_id`
    );
    const [trainings] = await db.query(
      `SELECT club_id, COUNT(*) AS n FROM training_groups
        WHERE created_at >= NOW() - INTERVAL 30 DAY GROUP BY club_id`
    );
    const [tournaments] = await db.query(
      `SELECT club_id, COUNT(*) AS n FROM tournaments
        WHERE name NOT REGEXP '^Treino [0-9]{4}-[0-9]{2}-[0-9]{2}$' GROUP BY club_id`
    );
    const map = (list) => new Map(list.map((r) => [r.club_id, Number(r.n) || 0]));
    const P = map(players), A = map(admins), T = map(trainings), TO = map(tournaments), S = map(signups);
    res.json(rows.map((c) => ({
      ...c,
      overdue: !!Number(c.overdue),
      players: P.get(c.id) || 0,
      signups: S.get(c.id) || 0,
      admins: A.get(c.id) || 0,
      trainings_30d: T.get(c.id) || 0,
      tournaments: TO.get(c.id) || 0,
      is_default: c.id === DEFAULT_CLUB_ID,
    })));
  } catch (err) {
    console.error("Erro em GET /platform/clubs:", err);
    res.status(500).json({ error: "Erro interno no servidor." });
  }
};

// GET /api/platform/clubs/:id
exports.getClub = async (req, res) => {
  const id = clubId(req);
  if (!id) return res.status(400).json({ error: "Clube inválido." });
  try {
    const [[club]] = await db.query(
      `SELECT id, name, domain, status, block_message, primary_color, secondary_color,
              background_color, theme_mode, logo_url, favicon_url, created_at, updated_at
         FROM clubs WHERE id = ?`,
      [id]
    );
    if (!club) return res.status(404).json({ error: "Clube não encontrado." });
    const [[billing]] = await db.query(
      `SELECT plan_name, monthly_price, contracted_at, next_due_date, payment_status, notes,
              ${OVERDUE_SQL} AS overdue
         FROM club_billing b WHERE club_id = ?`,
      [id]
    );
    const [admins] = await db.query(
      `SELECT u.id, u.name, u.email FROM club_admins ca JOIN users u ON u.id = ca.user_id
        WHERE ca.club_id = ? ORDER BY u.name`,
      [id]
    );
    const [payments] = await db.query(
      `SELECT id, reference_month, amount, paid_at, method, notes, created_at
         FROM club_payments WHERE club_id = ? ORDER BY paid_at DESC, id DESC LIMIT 60`,
      [id]
    );
    const [log] = await db.query(
      `SELECT l.id, l.action, l.details, l.created_at, u.name AS user_name
         FROM platform_audit_log l LEFT JOIN users u ON u.id = l.user_id
        WHERE l.club_id = ? ORDER BY l.id DESC LIMIT 30`,
      [id]
    );
    const [[players]] = await db.query(
      `SELECT COUNT(DISTINCT user_id) AS n FROM (
         SELECT i.user_id FROM inscriptions i JOIN tournaments t ON t.id = i.tournament_id WHERE t.club_id = ?
         UNION
         SELECT tp.user_id FROM training_participants tp JOIN training_groups tg ON tg.id = tp.group_id WHERE tg.club_id = ?
       ) x`,
      [id, id]
    );
    res.json({
      club: { ...club, is_default: club.id === DEFAULT_CLUB_ID },
      billing: billing ? { ...billing, overdue: !!Number(billing.overdue) } : null,
      admins,
      payments,
      log,
      players: Number(players.n) || 0,
    });
  } catch (err) {
    console.error("Erro em GET /platform/clubs/:id:", err);
    res.status(500).json({ error: "Erro interno no servidor." });
  }
};

// POST /api/platform/clubs  { name, domain, primary_color?, theme_mode? }
exports.createClub = async (req, res) => {
  const name = String(req.body?.name || "").trim();
  const domain = String(req.body?.domain || "").trim().toLowerCase();
  const primary = req.body?.primary_color || "#22c55e";
  const mode = req.body?.theme_mode || "dark";
  if (name.length < 2 || name.length > 100) return res.status(400).json({ error: "Informe o nome do clube (2 a 100 caracteres)." });
  if (!isDomain(domain)) return res.status(400).json({ error: "Endereço inválido. Exemplo: clube.birdify.com.br" });
  if (!isHex(primary)) return res.status(400).json({ error: "Cor principal inválida (use #RRGGBB)." });
  if (!THEME_MODES.includes(mode)) return res.status(400).json({ error: "Tema inválido." });
  try {
    const [[dup]] = await db.query("SELECT id FROM clubs WHERE domain = ?", [domain]);
    if (dup) return res.status(409).json({ error: "Já existe um clube com esse endereço." });
    const [r] = await db.query(
      "INSERT INTO clubs (name, domain, primary_color, theme_mode) VALUES (?, ?, ?, ?)",
      [name, domain, primary, mode]
    );
    await db.query("INSERT INTO club_billing (club_id) VALUES (?)", [r.insertId]);
    await audit(req, r.insertId, "club.create", { name, domain });
    res.status(201).json({ id: r.insertId });
  } catch (err) {
    console.error("Erro em POST /platform/clubs:", err);
    res.status(500).json({ error: "Erro interno no servidor." });
  }
};

// PUT /api/platform/clubs/:id  — dados e identidade visual
exports.updateClub = async (req, res) => {
  const id = clubId(req);
  if (!id) return res.status(400).json({ error: "Clube inválido." });
  const b = req.body || {};
  const fields = [];
  const values = [];
  const changed = {};
  const put = (col, val) => { fields.push(`${col} = ?`); values.push(val); changed[col] = val; };
  if (b.name !== undefined) {
    const n = String(b.name).trim();
    if (n.length < 2 || n.length > 100) return res.status(400).json({ error: "Nome inválido (2 a 100 caracteres)." });
    put("name", n);
  }
  if (b.domain !== undefined) {
    const d = String(b.domain).trim().toLowerCase();
    if (!isDomain(d)) return res.status(400).json({ error: "Endereço inválido. Exemplo: clube.birdify.com.br" });
    put("domain", d);
  }
  if (b.primary_color !== undefined) {
    if (!isHex(b.primary_color)) return res.status(400).json({ error: "Cor principal inválida (use #RRGGBB)." });
    put("primary_color", b.primary_color);
  }
  for (const col of ["secondary_color", "background_color"]) {
    if (b[col] !== undefined) {
      if (b[col] !== "" && b[col] !== null && !isHex(b[col])) return res.status(400).json({ error: "Cor inválida (use #RRGGBB)." });
      put(col, b[col] || null);
    }
  }
  if (b.theme_mode !== undefined) {
    if (!THEME_MODES.includes(b.theme_mode)) return res.status(400).json({ error: "Tema inválido." });
    put("theme_mode", b.theme_mode);
  }
  for (const col of ["logo_url", "favicon_url"]) {
    if (b[col] !== undefined) {
      if (b[col] !== null && !isSafeUrl(b[col])) return res.status(400).json({ error: "Endereço de imagem inválido." });
      put(col, b[col] || null);
    }
  }
  if (fields.length === 0) return res.status(400).json({ error: "Nada para atualizar." });
  try {
    if (changed.domain) {
      const [[dup]] = await db.query("SELECT id FROM clubs WHERE domain = ? AND id <> ?", [changed.domain, id]);
      if (dup) return res.status(409).json({ error: "Já existe um clube com esse endereço." });
    }
    values.push(id);
    const [r] = await db.query(`UPDATE clubs SET ${fields.join(", ")} WHERE id = ?`, values);
    if (r.affectedRows === 0) return res.status(404).json({ error: "Clube não encontrado." });
    await audit(req, id, "club.update", changed);
    res.json({ message: "Clube atualizado." });
  } catch (err) {
    console.error("Erro em PUT /platform/clubs/:id:", err);
    res.status(500).json({ error: "Erro interno no servidor." });
  }
};

// POST /api/platform/clubs/:id/block  { message }
exports.blockClub = async (req, res) => {
  const id = clubId(req);
  if (!id) return res.status(400).json({ error: "Clube inválido." });
  if (id === DEFAULT_CLUB_ID) return res.status(400).json({ error: "O clube padrão do Birdify não pode ser bloqueado." });
  const message = String(req.body?.message || "").trim();
  if (message.length < 5 || message.length > 500) {
    return res.status(400).json({ error: "Escreva a mensagem que o clube vai ver (5 a 500 caracteres)." });
  }
  try {
    const [r] = await db.query("UPDATE clubs SET status = 'bloqueado', block_message = ? WHERE id = ?", [message, id]);
    if (r.affectedRows === 0) return res.status(404).json({ error: "Clube não encontrado." });
    await audit(req, id, "club.block", { message });
    res.json({ message: "Clube bloqueado." });
  } catch (err) {
    console.error("Erro em POST /platform/clubs/:id/block:", err);
    res.status(500).json({ error: "Erro interno no servidor." });
  }
};

// POST /api/platform/clubs/:id/unblock
exports.unblockClub = async (req, res) => {
  const id = clubId(req);
  if (!id) return res.status(400).json({ error: "Clube inválido." });
  try {
    const [r] = await db.query("UPDATE clubs SET status = 'ativo' WHERE id = ?", [id]);
    if (r.affectedRows === 0) return res.status(404).json({ error: "Clube não encontrado." });
    await audit(req, id, "club.unblock", null);
    res.json({ message: "Clube liberado." });
  } catch (err) {
    console.error("Erro em POST /platform/clubs/:id/unblock:", err);
    res.status(500).json({ error: "Erro interno no servidor." });
  }
};

// POST /api/platform/clubs/:id/admins
//   { email }                    → vincula conta ADMIN existente
//   { email, name, password }    → cria conta ADMIN nova e vincula
// Conta de JOGADOR não vira admin: regra de produto (admin nunca joga).
exports.addAdmin = async (req, res) => {
  const id = clubId(req);
  if (!id) return res.status(400).json({ error: "Clube inválido." });
  const email = String(req.body?.email || "").trim().toLowerCase();
  const name = String(req.body?.name || "").trim();
  const password = String(req.body?.password || "");
  if (!isEmail(email)) return res.status(400).json({ error: "Informe um e-mail válido." });
  try {
    const [[club]] = await db.query("SELECT id FROM clubs WHERE id = ?", [id]);
    if (!club) return res.status(404).json({ error: "Clube não encontrado." });
    const [[user]] = await db.query("SELECT id, role FROM users WHERE email = ?", [email]);
    let userId;
    if (user) {
      if (user.role !== "ADMIN") {
        return res.status(409).json({ error: "Esse e-mail é de uma conta de jogador. Use outro e-mail para a conta de administrador." });
      }
      userId = user.id;
    } else {
      if (name.length < 2) return res.status(400).json({ error: "Conta nova: informe o nome do administrador." });
      const pwErr = passwordError(password, email);
      if (pwErr) return res.status(400).json({ error: `Conta nova: ${pwErr.charAt(0).toLowerCase()}${pwErr.slice(1)}` });
      const hash = bcrypt.hashSync(password, 10);
      const [r] = await db.query(
        "INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'ADMIN')",
        [name, email, hash]
      );
      userId = r.insertId;
    }
    await db.query("INSERT IGNORE INTO club_admins (user_id, club_id) VALUES (?, ?)", [userId, id]);
    await audit(req, id, "admin.add", { email, created: !user });
    res.status(201).json({ message: user ? "Administrador vinculado." : "Conta criada e vinculada.", user_id: userId });
  } catch (err) {
    console.error("Erro em POST /platform/clubs/:id/admins:", err);
    res.status(500).json({ error: "Erro interno no servidor." });
  }
};

// DELETE /api/platform/clubs/:id/admins/:userId  (só desvincula; a conta continua)
exports.removeAdmin = async (req, res) => {
  const id = clubId(req);
  const userId = parseInt(req.params.userId, 10);
  if (!id || !userId) return res.status(400).json({ error: "Dados inválidos." });
  try {
    const [r] = await db.query("DELETE FROM club_admins WHERE club_id = ? AND user_id = ?", [id, userId]);
    if (r.affectedRows === 0) return res.status(404).json({ error: "Vínculo não encontrado." });
    await audit(req, id, "admin.remove", { user_id: userId });
    res.json({ message: "Administrador desvinculado." });
  } catch (err) {
    console.error("Erro em DELETE /platform/clubs/:id/admins:", err);
    res.status(500).json({ error: "Erro interno no servidor." });
  }
};

// PUT /api/platform/clubs/:id/billing
exports.updateBilling = async (req, res) => {
  const id = clubId(req);
  if (!id) return res.status(400).json({ error: "Clube inválido." });
  const b = req.body || {};
  const plan = b.plan_name ? String(b.plan_name).trim().slice(0, 80) : null;
  const price = b.monthly_price === "" || b.monthly_price == null ? null : Number(b.monthly_price);
  const isDate = (d) => d == null || d === "" || /^\d{4}-\d{2}-\d{2}$/.test(d);
  if (price !== null && (!Number.isFinite(price) || price < 0)) return res.status(400).json({ error: "Valor mensal inválido." });
  if (!isDate(b.contracted_at) || !isDate(b.next_due_date)) return res.status(400).json({ error: "Data inválida." });
  const status = b.payment_status || "em_dia";
  if (!PAY_STATUS.includes(status)) return res.status(400).json({ error: "Status de pagamento inválido." });
  const notes = b.notes ? String(b.notes).slice(0, 1000) : null;
  try {
    const [[club]] = await db.query("SELECT id FROM clubs WHERE id = ?", [id]);
    if (!club) return res.status(404).json({ error: "Clube não encontrado." });
    await db.query(
      `INSERT INTO club_billing (club_id, plan_name, monthly_price, contracted_at, next_due_date, payment_status, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE plan_name = VALUES(plan_name), monthly_price = VALUES(monthly_price),
         contracted_at = VALUES(contracted_at), next_due_date = VALUES(next_due_date),
         payment_status = VALUES(payment_status), notes = VALUES(notes)`,
      [id, plan, price, b.contracted_at || null, b.next_due_date || null, status, notes]
    );
    await audit(req, id, "billing.update", { plan_name: plan, monthly_price: price, next_due_date: b.next_due_date || null, payment_status: status });
    res.json({ message: "Assinatura atualizada." });
  } catch (err) {
    console.error("Erro em PUT /platform/clubs/:id/billing:", err);
    res.status(500).json({ error: "Erro interno no servidor." });
  }
};

// POST /api/platform/clubs/:id/payments
//   { reference_month: 'AAAA-MM', amount, paid_at: 'AAAA-MM-DD', method?, notes?, advance_due? }
// advance_due=true: marca em dia e empurra o vencimento 1 mês.
exports.addPayment = async (req, res) => {
  const id = clubId(req);
  if (!id) return res.status(400).json({ error: "Clube inválido." });
  const b = req.body || {};
  const amount = Number(b.amount);
  if (!/^\d{4}-\d{2}$/.test(b.reference_month || "")) return res.status(400).json({ error: "Informe o mês de referência (AAAA-MM)." });
  if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ error: "Informe o valor pago." });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.paid_at || "")) return res.status(400).json({ error: "Informe a data do pagamento." });
  try {
    const [[club]] = await db.query("SELECT id FROM clubs WHERE id = ?", [id]);
    if (!club) return res.status(404).json({ error: "Clube não encontrado." });
    const [r] = await db.query(
      `INSERT INTO club_payments (club_id, reference_month, amount, paid_at, method, notes, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, b.reference_month, amount, b.paid_at, b.method ? String(b.method).slice(0, 40) : null,
        b.notes ? String(b.notes).slice(0, 500) : null, req.user.id]
    );
    if (b.advance_due) {
      await db.query("INSERT IGNORE INTO club_billing (club_id) VALUES (?)", [id]);
      await db.query(
        `UPDATE club_billing
            SET payment_status = 'em_dia',
                next_due_date = CASE WHEN next_due_date IS NULL THEN NULL ELSE DATE_ADD(next_due_date, INTERVAL 1 MONTH) END
          WHERE club_id = ?`,
        [id]
      );
    }
    await audit(req, id, "payment.add", { reference_month: b.reference_month, amount, paid_at: b.paid_at });
    res.status(201).json({ id: r.insertId });
  } catch (err) {
    console.error("Erro em POST /platform/clubs/:id/payments:", err);
    res.status(500).json({ error: "Erro interno no servidor." });
  }
};

// DELETE /api/platform/clubs/:id/payments/:paymentId
exports.deletePayment = async (req, res) => {
  const id = clubId(req);
  const pid = parseInt(req.params.paymentId, 10);
  if (!id || !pid) return res.status(400).json({ error: "Dados inválidos." });
  try {
    const [r] = await db.query("DELETE FROM club_payments WHERE id = ? AND club_id = ?", [pid, id]);
    if (r.affectedRows === 0) return res.status(404).json({ error: "Pagamento não encontrado." });
    await audit(req, id, "payment.delete", { payment_id: pid });
    res.json({ message: "Pagamento removido." });
  } catch (err) {
    console.error("Erro em DELETE /platform/clubs/:id/payments:", err);
    res.status(500).json({ error: "Erro interno no servidor." });
  }
};

// GET /api/platform/players?club=<id|none>&q=&limit=&offset=
// Jogadores cadastrados (conta global) com o clube onde se cadastraram.
// summary: total por clube de cadastro (inclui "sem registro").
exports.listPlayers = async (req, res) => {
  try {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 200);
    const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);
    const q = String(req.query.q || "").trim().slice(0, 100);
    const club = String(req.query.club || "");

    const where = ["u.role = 'PLAYER'"];
    const params = [];
    if (club === "none") where.push("u.signup_club_id IS NULL");
    else if (/^\d+$/.test(club)) { where.push("u.signup_club_id = ?"); params.push(Number(club)); }
    if (q) { where.push("(u.name LIKE ? OR u.email LIKE ?)"); params.push(`%${q}%`, `%${q}%`); }
    const W = where.join(" AND ");

    const [[{ total }]] = await db.query(`SELECT COUNT(*) AS total FROM users u WHERE ${W}`, params);
    const [rows] = await db.query(
      `SELECT u.id, u.name, u.email, u.gender, u.created_at,
              u.signup_club_id, u.signup_club_source,
              c.name AS signup_club_name, c.domain AS signup_club_domain,
              (SELECT MAX(x.at) FROM (
                 SELECT tp.joined_at AS at FROM training_participants tp WHERE tp.user_id = u.id
                 UNION ALL
                 SELECT i.created_at FROM inscriptions i WHERE i.user_id = u.id
               ) x) AS last_activity
         FROM users u
         LEFT JOIN clubs c ON c.id = u.signup_club_id
        WHERE ${W}
        ORDER BY u.created_at DESC, u.id DESC
        LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );
    const [summary] = await db.query(
      `SELECT u.signup_club_id AS club_id, c.name AS club_name, c.domain,
              COUNT(*) AS n,
              SUM(u.signup_club_source = 'estimado') AS estimados
         FROM users u LEFT JOIN clubs c ON c.id = u.signup_club_id
        WHERE u.role = 'PLAYER'
        GROUP BY u.signup_club_id, c.name, c.domain
        ORDER BY n DESC`
    );
    res.json({
      total: Number(total) || 0,
      players: rows,
      summary: summary.map((s) => ({ ...s, n: Number(s.n) || 0, estimados: Number(s.estimados) || 0 })),
    });
  } catch (err) {
    console.error("Erro em GET /platform/players:", err);
    res.status(500).json({ error: "Erro interno no servidor." });
  }
};
