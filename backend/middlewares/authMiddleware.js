const jwt = require("jsonwebtoken");
const db = require("../db");

const requireAuth = (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ message: "Acesso negado. Token não fornecido." });
  }

  const token = authHeader.split(" ")[1];

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ message: "Token inválido ou expirado." });
  }
};

// requireAdmin: exige role ADMIN (porta grossa) E vínculo do usuário com o
// clube do domínio atual via club_admins (porta fina). O role global não basta
// — sem uma linha (user_id, club_id) em club_admins, um admin de outro clube
// que aponte o token para este domínio recebe 403.
// Super Admin da plataforma (2026-12-05): dono do Birdify. Fica numa tabela
// própria (platform_admins), separada do role ADMIN e de club_admins.
async function isPlatformAdmin(userId) {
  if (!userId) return false;
  const [rows] = await db.query(
    "SELECT 1 FROM platform_admins WHERE user_id = ? LIMIT 1",
    [userId]
  );
  return rows.length > 0;
}

const requireAdmin = (req, res, next) => {
  requireAuth(req, res, async () => {
    if (req.user.role !== "ADMIN") {
      return res.status(403).json({ message: "Acesso restrito a administradores." });
    }

    // Super Admin entra no painel de qualquer clube (decisão 2026-12-05).
    try {
      if (await isPlatformAdmin(req.user.id)) return next();
    } catch (err) {
      console.error("Erro ao validar super admin:", err);
      return res.status(500).json({ message: "Erro interno no servidor." });
    }

    const clubId = req.club?.id;
    if (!clubId) {
      return res.status(400).json({ message: "Clube não identificado." });
    }

    try {
      const [rows] = await db.query(
        "SELECT 1 FROM club_admins WHERE user_id = ? AND club_id = ? LIMIT 1",
        [req.user.id, clubId]
      );
      if (rows.length === 0) {
        return res.status(403).json({ message: "Você não administra este clube." });
      }
      next();
    } catch (err) {
      console.error("Erro ao validar vínculo admin↔clube:", err);
      return res.status(500).json({ message: "Erro interno no servidor." });
    }
  });
};

// blockAdmin: fecha rotas de fluxo de jogador (marcar score, entrar em grupo,
// se inscrever em torneio, reservar tee time) pra qualquer conta com role
// ADMIN. Regra de produto (2026-08-28): conta admin nunca executa ação de
// jogador em nenhum clube. Encadeia DEPOIS de requireAuth — sem token o 401
// vem antes; com token de player passa transparente.
const blockAdmin = (req, res, next) => {
  requireAuth(req, res, () => {
    if (req.user?.role === "ADMIN") {
      return res.status(403).json({
        message: "Contas administrativas não podem executar ações de jogador.",
        code: "ADMIN_BLOCKED_FROM_PLAYER_ACTIONS",
      });
    }
    next();
  });
};

// requirePlatformAdmin: rotas /api/platform/* (painel do Super Admin).
const requirePlatformAdmin = (req, res, next) => {
  requireAuth(req, res, async () => {
    try {
      if (await isPlatformAdmin(req.user.id)) return next();
      return res.status(403).json({ message: "Acesso restrito ao administrador da plataforma." });
    } catch (err) {
      console.error("Erro ao validar super admin:", err);
      return res.status(500).json({ message: "Erro interno no servidor." });
    }
  });
};

module.exports = { requireAuth, requireAdmin, blockAdmin, requirePlatformAdmin, isPlatformAdmin };
