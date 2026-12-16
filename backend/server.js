process.env.TZ = "America/Sao_Paulo";

require("dotenv").config({ quiet: true });
const http   = require("http");
const path   = require("path");
const fs     = require("fs");
const express = require("express");
const { Server } = require("socket.io");
const cors   = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const multer = require("multer");
const db = require("./db");

const rateLimit = require("express-rate-limit");
const { initCronJobs } = require("./services/cronService");
const socketService = require("./services/socketService");
const jwt = require("jsonwebtoken");
const { requireAdmin, requireAuth, requirePlatformAdmin, isPlatformAdmin } = require("./middlewares/authMiddleware");
const { imageFileFilter, safeImageExt, verifyUploadedImage } = require("./utils/imageUpload");

const authRoutes = require("./routes/authRoutes");
const tournamentRoutes = require("./routes/tournamentRoutes");
const groupRoutes = require("./routes/groupRoutes");
const scoreRoutes = require("./routes/scoreRoutes");
const courseRoutes = require("./routes/courseRoutes");
const leaderboardRoutes = require("./routes/leaderboardRoutes");
const exportRoutes = require("./routes/exportRoutes");
const inscriptionRoutes = require("./routes/inscriptionRoutes");
const trainingRoutes = require("./routes/trainingRoutes");
const circuitRoutes = require("./routes/circuitRoutes");
const adminRoutes = require("./routes/adminRoutes");
const userRoutes = require("./routes/userRoutes");
const playerRoutes = require("./routes/playerRoutes");
const tournamentDuplaRoutes = require("./routes/tournamentDuplaRoutes");
const platformRoutes = require("./routes/platformRoutes");
const { saveMyPhoto } = require("./controllers/userController");

// Sem segredo do JWT qualquer um forjaria login — não sobe (auditoria 2026-12-09).
if (!process.env.JWT_SECRET) {
  console.error("JWT_SECRET não definido no .env — servidor não vai subir.");
  process.exit(1);
}
if (process.env.JWT_SECRET.length < 32) {
  console.warn("Aviso de segurança: JWT_SECRET tem menos de 32 caracteres. Troque por um segredo longo e aleatório.");
}

const app = express();
const server = http.createServer(app);

// Produção roda atrás do Nginx (mesma máquina), que manda o IP real em
// X-Forwarded-For. Sem isto o req.ip é sempre 127.0.0.1 e o limite de login
// vale pra todos juntos (e o express-rate-limit enche o log de
// ERR_ERL_UNEXPECTED_X_FORWARDED_FOR). "loopback": só acredita no cabeçalho
// quando a conexão vem da própria máquina — quem bater direto na porta 3001
// pela internet não consegue forjar o IP pra driblar o limite.
app.set("trust proxy", "loopback");

// Aceita lista separada por vírgula (FRONTEND_URLS) para suportar
// staging + produção + previews simultaneamente. Mantém compatibilidade
// com FRONTEND_URL (singular) já usado em produção.
const ALLOWED_ORIGINS = (process.env.FRONTEND_URLS || process.env.FRONTEND_URL || "https://birdify.com.br")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const corsOriginCheck = (origin, callback) => {
  // Requisições sem Origin (curl, healthcheck, mesmo host) são permitidas.
  if (!origin) return callback(null, true);
  if (ALLOWED_ORIGINS.includes(origin)) return callback(null, true);
  return callback(new Error(`Origem não autorizada: ${origin}`));
};

const io = new Server(server, {
  cors: { origin: ALLOWED_ORIGINS, methods: ["GET", "POST"] },
});

socketService.setIo(io);

// Clube da conexão de socket — mesma regra do Detetive de Domínios (host real;
// fora de produção o Origin pode sobrescrever, pros testes multi-clube).
async function socketClubId(socket) {
  try {
    const h = socket.handshake.headers || {};
    let domain = String(h.host || "").split(":")[0];
    if (process.env.NODE_ENV !== "production" && h.origin) {
      try { domain = new URL(h.origin).hostname; } catch (_) {}
    }
    if (domain === "127.0.0.1") domain = "localhost";
    const [rows] = await db.query("SELECT id FROM clubs WHERE domain = ?", [domain]);
    return rows.length > 0 ? rows[0].id : 1;
  } catch (_) {
    return 1;
  }
}

io.on("connection", (socket) => {
  const clubIdP = socketClubId(socket);
  // Só entra na sala de um treino do próprio clube.
  socket.on("join:training", async (groupId) => {
    try {
      const cid = await clubIdP;
      const [rows] = await db.query(
        "SELECT id FROM training_groups WHERE id = ? AND club_id = ?",
        [Number(groupId) || 0, cid]
      );
      if (rows.length > 0) socket.join(`training:${rows[0].id}`);
    } catch (err) {
      console.error("Erro ao entrar na sala do treino:", err.message);
    }
  });
  socket.on("leave:training", (groupId) => {
    socket.leave(`training:${Number(groupId) || 0}`);
  });
  // Ranking do dia: uma sala por clube.
  socket.on("join:ranking", async () => {
    const cid = await clubIdP;
    socket.join(`training:ranking:${cid}`);
  });
});

// ─── Upload de logos de patrocinadores ────────────────────────────────────────
const sponsorUploadsDir = path.join(__dirname, "public", "uploads", "sponsors");
fs.mkdirSync(sponsorUploadsDir, { recursive: true });

const sponsorUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, sponsorUploadsDir),
    filename: (req, file, cb) => {
      // Extensão vem do tipo validado, nunca do nome original (ver utils/imageUpload.js).
      cb(null, `${Date.now()}-${Math.random().toString(36).slice(2)}${safeImageExt(file)}`);
    },
  }),
  limits: { fileSize: 3 * 1024 * 1024 },
  fileFilter: imageFileFilter(),
});

// ─── Upload de foto de perfil do jogador (mesmo padrão dos sponsors) ─────────
const avatarUploadsDir = path.join(__dirname, "public", "uploads", "avatars");
fs.mkdirSync(avatarUploadsDir, { recursive: true });

const avatarUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, avatarUploadsDir),
    filename: (req, file, cb) => {
      // Extensão vem do tipo validado, nunca do nome original (ver utils/imageUpload.js).
      cb(null, `${Date.now()}-${Math.random().toString(36).slice(2)}${safeImageExt(file)}`);
    },
  }),
  limits: { fileSize: 3 * 1024 * 1024 },
  fileFilter: imageFileFilter(),
});

// Helmet como primeiro middleware — protege contra vulnerabilidades HTTP comuns.
// crossOriginResourcePolicy: false libera as imagens dos patrocinadores
// (/public/uploads) caso frontend e backend compartilhem domínio.
app.use(helmet({ crossOriginResourcePolicy: false }));

app.use(cors({ origin: corsOriginCheck, credentials: true }));
app.use(express.static(path.join(__dirname, "public")));
app.use(express.json({ limit: "50kb" }));

// Logger de requisições apenas fora de produção — console limpo no servidor.
if (!["production", "test"].includes(process.env.NODE_ENV)) {
  app.use(morgan("dev"));
}

// Limites de tentativa (auditoria 2026-12-09). Só funcionam por pessoa
// porque o "trust proxy" acima faz o req.ip ser o IP real do cliente; antes
// todo mundo chegava como 127.0.0.1 (Nginx) e dividia o mesmo limite.
// Clube costuma ter um Wi-Fi só pra todos: login com sucesso não conta, e o
// limite de cadastro comporta um dia de torneio com gente nova.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: "Muitas tentativas. Aguarde 15 minutos e tente novamente.",
    message: "Muitas tentativas. Aguarde 15 minutos e tente novamente.",
  },
});

const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: "Limite de cadastros atingido. Tente novamente em 1 hora.",
    message: "Limite de cadastros atingido. Tente novamente em 1 hora.",
  },
});

// Esqueci a senha: evita disparo de e-mail em massa.
const forgotLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: "Muitos pedidos de recuperação. Tente novamente em 1 hora.",
    message: "Muitos pedidos de recuperação. Tente novamente em 1 hora.",
  },
});

// Redefinir senha: evita adivinhar o código do link.
const resetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: "Muitas tentativas. Aguarde 15 minutos e tente novamente.",
    message: "Muitas tentativas. Aguarde 15 minutos e tente novamente.",
  },
});

// Detetive de Domínios — multi-clubes
app.use(async (req, res, next) => {
  try {
    let domain = req.hostname;
    // Em produção o tenant é resolvido SÓ pelo host real da requisição
    // (o Nginx garante isso via server_name) — nunca pelo header Origin,
    // que é declarado pelo cliente e forjável por qualquer requisição
    // fora de um navegador (curl, script, app). Achado crítico da
    // auditoria de segurança 2026-09-17: vazamento cross-tenant.
    // Fora de produção, scripts/verify/*multitenant.js dependem desse
    // override pra simular 2 clubes contra um único backend local sem
    // precisar de DNS/hosts reais — por isso o gate por NODE_ENV, não
    // remoção total.
    if (process.env.NODE_ENV !== "production" && req.headers.origin) {
      const url = new URL(req.headers.origin);
      domain = url.hostname;
    }
    if (domain === "127.0.0.1") domain = "localhost";
    const [clubs] = await db.query("SELECT * FROM clubs WHERE domain = ?", [
      domain,
    ]);
    req.club =
      clubs.length > 0
        ? clubs[0]
        : {
            id: 1,
            name: "Birdify Padrão",
            primary_color: "#22c55e",
            logo_url: "",
          };
    next();
  } catch (error) {
    console.error("🕵️ Erro no Detetive de Domínios:", error);
    req.club = { id: 1, name: "Birdify Erro", primary_color: "#22c55e" };
    next();
  }
});

// Clube bloqueado pelo Super Admin (2026-12-05): o sistema segue rodando,
// mas ninguém do clube usa — toda API responde 423 com a mensagem definida.
// Passam: tema (o front precisa da mensagem), login, painel da plataforma e
// o próprio Super Admin (pra dar suporte mesmo com o clube travado).
const BLOCK_ALLOW = ["/api/theme", "/api/auth", "/api/platform", "/api/admin/me"];
const DEFAULT_BLOCK_MESSAGE = "O acesso a este clube está temporariamente suspenso. Fale com a administração do clube.";
app.use(async (req, res, next) => {
  if (req.club?.status !== "bloqueado") return next();
  if (!req.path.startsWith("/api/")) return next();
  if (BLOCK_ALLOW.some((p) => req.path === p || req.path.startsWith(p + "/"))) return next();
  const auth = req.headers.authorization || "";
  if (auth.startsWith("Bearer ")) {
    try {
      const decoded = jwt.verify(auth.slice(7), process.env.JWT_SECRET);
      if (await isPlatformAdmin(decoded.id)) return next();
    } catch (_) { /* token inválido: trata como bloqueado */ }
  }
  return res.status(423).json({
    code: "CLUB_BLOCKED",
    message: req.club.block_message || DEFAULT_BLOCK_MESSAGE,
  });
});

app.use("/api/auth/login", loginLimiter);
app.use("/api/auth/register", registerLimiter);
app.use("/api/auth/forgot-password", forgotLimiter);
app.use("/api/auth/reset-password", resetLimiter);
app.use("/api/auth", authRoutes);
app.use("/api/tournaments", tournamentRoutes);
app.use("/api/groups", groupRoutes);
app.use("/api/scores", scoreRoutes);
app.use("/api/courses", courseRoutes);
app.use("/api/leaderboard", leaderboardRoutes);
app.use("/api/export", exportRoutes);
app.use("/api/inscriptions", inscriptionRoutes);
app.use("/api/training", trainingRoutes);
app.use("/api/circuits", circuitRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/users", userRoutes);
app.use("/api/players", playerRoutes);
app.use("/api/tournament-duplas", tournamentDuplaRoutes);
app.use("/api/platform", platformRoutes);

// Upload de imagem do Super Admin (logo/favicon de qualquer clube).
app.post(
  "/api/platform/upload",
  requirePlatformAdmin,
  sponsorUpload.single("logo"),
  verifyUploadedImage,
  (req, res) => {
    if (!req.file) return res.status(400).json({ error: "Nenhum arquivo enviado." });
    res.json({ url: `/uploads/sponsors/${req.file.filename}` });
  }
);

// Upload da foto de perfil — requireAuth (qualquer usuário logado, só a própria foto)
app.post(
  "/api/users/me/photo",
  requireAuth,
  avatarUpload.single("photo"),
  verifyUploadedImage,
  saveMyPhoto
);

app.post(
  "/api/sponsors/upload",
  requireAdmin,
  sponsorUpload.single("logo"),
  verifyUploadedImage,
  (req, res) => {
    if (!req.file) return res.status(400).json({ error: "Nenhum arquivo enviado." });
    res.json({ url: `/uploads/sponsors/${req.file.filename}` });
  }
);

app.get("/api/theme", (req, res) => {
  res.json({
    id: req.club.id,
    name: req.club.name,
    domain: req.club.domain,
    primary_color: req.club.primary_color,
    secondary_color: req.club.secondary_color || null,
    background_color: req.club.background_color || null,
    theme_mode: req.club.theme_mode || "dark",
    logo_url: req.club.logo_url,
    favicon_url: req.club.favicon_url || null,
    blocked: req.club.status === "bloqueado",
    block_message: req.club.status === "bloqueado"
      ? (req.club.block_message || DEFAULT_BLOCK_MESSAGE)
      : null,
  });
});

// Rota de API inexistente: JSON em português (antes vinha a página HTML do
// Express, que o app não sabe mostrar) — 2026-12-15.
app.use("/api", (req, res) => {
  res.status(404).json({ error: "Recurso não encontrado.", message: "Recurso não encontrado." });
});

app.use((err, req, res, next) => {
  // Corpo JSON malformado: erro do cliente (400), não do servidor (500).
  if (err && err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Dados enviados em formato inválido.", message: "Dados enviados em formato inválido." });
  }
  // Upload recusado (tipo/tamanho): resposta clara em vez de 500.
  if (err instanceof multer.MulterError) {
    const msg = err.code === "LIMIT_FILE_SIZE" ? "Imagem muito grande (máx. 3 MB)." : "Upload inválido.";
    return res.status(400).json({ error: msg });
  }
  if (err?.code === "INVALID_IMAGE") {
    return res.status(400).json({ error: err.message });
  }
  console.error("💥 Erro não tratado:", err);
  res.status(500).json({ error: "Erro interno no servidor." });
});

process.on("uncaughtException", (err) => {
  console.error("💥 uncaughtException:", err.message, err.stack);
});

process.on("unhandledRejection", (reason) => {
  console.error("💥 unhandledRejection:", reason);
});

// Testes (jest define NODE_ENV=test) fazem `require("./server")` e usam o
// `app` via supertest, sem abrir porta nem agendar cron. Não usar
// `require.main === module`: o PM2 em fork mode carrega o script via
// require() e o servidor nunca subiria em produção.
if (process.env.NODE_ENV !== "test") {
  initCronJobs();
  const PORT = process.env.PORT || 3001;
  server.listen(PORT, () => {
    console.log(`🚀 Birdify Engine rodando na porta ${PORT}`);
    console.log(`🔌 Socket.io ativo — tempo real habilitado`);
    console.log(`🕵️  Detetive Multi-Clubes ativado.`);
    console.log(`⏰ Cron de treinos ativado.`);
  });
}

module.exports = { app, server, io };
