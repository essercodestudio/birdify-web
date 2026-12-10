// backend/controllers/authController.js
const db = require("../db");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const nodemailer = require("nodemailer");
const jwt = require("jsonwebtoken");
const { isPlatformAdmin } = require("../middlewares/authMiddleware");
const { passwordError } = require("../utils/passwordPolicy");

// Código de "esqueci a senha": o e-mail leva o código; o banco guarda só o
// hash. Quem ler o banco (backup vazado) não consegue trocar a senha de
// ninguém (auditoria 2026-12-09).
const hashResetToken = (token) => crypto.createHash("sha256").update(String(token)).digest("hex");

// Mesma mensagem pra e-mail inexistente e senha errada: não revela quem tem conta.
const LOGIN_FAIL = "E-mail ou senha incorretos.";

const escapeHtml = (str) =>
  String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");

// 1. REGISTRO
exports.register = async (req, res) => {
  try {
    const { name, email, password, gender } = req.body;

    if (!name || !email || !password || !gender) {
      return res.status(400).json({ message: "Preencha todos os campos!" });
    }

    const pwErr = passwordError(password, email);
    if (pwErr) return res.status(400).json({ message: pwErr });

    const checkQuery = "SELECT email FROM users WHERE email = ?";
    const [existingUsers] = await db.execute(checkQuery, [email]);

    if (existingUsers.length > 0) {
      return res.status(400).json({ message: "E-mail já está em uso." });
    }

    const salt = bcrypt.genSaltSync(10);
    const hash = bcrypt.hashSync(password, salt);
    const userRole = "PLAYER";

    // signup_club_id (2026-12-08): clube do domínio onde o cadastro foi feito —
    // o Super Admin vê de onde vem cada jogador.
    const insertQuery =
      "INSERT INTO users (name, email, password_hash, gender, role, signup_club_id, signup_club_source) VALUES (?, ?, ?, ?, ?, ?, 'cadastro')";
    const [result] = await db.execute(insertQuery, [
      name,
      email,
      hash,
      gender,
      userRole,
      req.club?.id || null,
    ]);

    res
      .status(201)
      .json({
        message: "Usuário criado com sucesso!",
        userId: result.insertId,
      });
  } catch (error) {
    console.error("Erro no registro:", error);
    res.status(500).json({ error: "Erro interno no servidor." });
  }
};

// 2. LOGIN
exports.login = async (req, res) => {
  try {
    const { email, password, keepConnected } = req.body;
    if (typeof email !== "string" || typeof password !== "string" || !email || !password) {
      return res.status(400).json({ message: "Informe e-mail e senha." });
    }

    const query = "SELECT * FROM users WHERE email = ?";
    const [users] = await db.execute(query, [email.trim()]);

    // Conta inexistente e senha errada respondem igual (mesmo status e
    // mensagem) — antes dava pra descobrir quais e-mails têm cadastro.
    if (users.length === 0) {
      return res.status(401).json({ message: LOGIN_FAIL });
    }

    const user = users[0];
    const isMatch = await bcrypt.compare(password, user.password_hash);

    if (!isMatch) return res.status(401).json({ message: LOGIN_FAIL });

    // "Manter conectado" = 90 dias (era 365). Com a revogação por
    // token_version, trocar a senha derruba todas as sessões na hora.
    const expiresIn = keepConnected ? "90d" : "1d";
    const token = jwt.sign(
      { id: user.id, role: user.role, tv: Number(user.token_version) || 0 },
      process.env.JWT_SECRET,
      { expiresIn, algorithm: "HS256" }
    );

    res.json({
      message: "Login realizado com sucesso!",
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        gender: user.gender,
        is_platform_admin: await isPlatformAdmin(user.id),
      },
    });
  } catch (error) {
    console.error("Erro no login:", error);
    res.status(500).json({ error: "Erro interno no servidor." });
  }
};

// ==========================================
// NOVAS FUNÇÕES: RECUPERAÇÃO DE SENHA
// ==========================================

// 4. ESQUECI MINHA SENHA (Envia o e-mail)
exports.forgotPassword = async (req, res) => {
  // Resposta SEMPRE igual (status, texto e tempo), exista ou não o e-mail:
  // não dá pra usar esta tela pra descobrir quem tem conta. O envio do
  // e-mail roda em segundo plano pelo mesmo motivo (tempo de resposta).
  const GENERIC = "Se esse e-mail estiver cadastrado, enviamos um link para redefinir a senha.";
  try {
    const email = typeof req.body?.email === "string" ? req.body.email.trim() : "";
    if (!email) return res.status(400).json({ message: "Informe o e-mail." });

    const [users] = await db.execute("SELECT id, name, email FROM users WHERE email = ?", [email]);
    res.json({ message: GENERIC });
    if (users.length === 0) return;

    const user = users[0];
    const resetToken = crypto.randomBytes(32).toString("hex");
    const resetExpires = new Date(Date.now() + 3600000); // 1 hora

    await db.execute(
      "UPDATE users SET reset_password_token = ?, reset_password_expires = ? WHERE id = ?",
      [hashResetToken(resetToken), resetExpires, user.id]
    );

    const transporter = nodemailer.createTransport({
      host: process.env.EMAIL_HOST,
      port: 465,
      secure: true,
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
      },
    });

    const frontendUrl = process.env.FRONTEND_URL || "http://localhost:3000";
    const resetUrl = `${frontendUrl}/reset-password/${resetToken}`;

    await transporter.sendMail({
      from: '"Suporte Birdify" <suporte@birdify.com.br>',
      to: user.email,
      subject: "Recuperação de Senha - Birdify",
      html: `
                <div style="font-family: Arial, sans-serif; padding: 20px; color: #333;">
                    <h2 style="color: #22c55e;">Olá, ${escapeHtml(user.name)}!</h2>
                    <p>Recebemos um pedido para redefinir sua senha no Birdify.</p>
                    <p>Clique no botão abaixo para criar uma nova senha (o link expira em 1 hora):</p>
                    <a href="${resetUrl}" style="display: inline-block; padding: 12px 20px; background-color: #22c55e; color: #fff; text-decoration: none; border-radius: 5px; font-weight: bold; margin-top: 10px;">Redefinir Minha Senha</a>
                    <p style="margin-top: 20px; font-size: 12px; color: #999;">Se não foi você que solicitou, pode ignorar este e-mail. Sua senha continua a mesma.</p>
                </div>
            `,
    });
  } catch (error) {
    console.error("Erro ao solicitar recuperação:", error);
    if (!res.headersSent) res.status(500).json({ message: "Erro interno no servidor." });
  }
};

// 5. REDEFINIR A SENHA (Quando o usuário digita a senha nova)
exports.resetPassword = async (req, res) => {
  try {
    const { token, newPassword } = req.body;

    if (typeof token !== "string" || typeof newPassword !== "string" || !token || !newPassword) {
      return res.status(400).json({ message: "Dados inválidos." });
    }

    // O banco guarda o hash do código; compara hash com hash.
    const query =
      "SELECT id, email FROM users WHERE reset_password_token = ? AND reset_password_expires > NOW()";
    const [users] = await db.execute(query, [hashResetToken(token)]);

    if (users.length === 0) {
      return res
        .status(400)
        .json({
          message: "O link é inválido ou já expirou. Solicite novamente.",
        });
    }

    const userId = users[0].id;

    const pwErr = passwordError(newPassword, users[0].email);
    if (pwErr) return res.status(400).json({ message: pwErr });

    // Criptografa a NOVA senha
    const salt = bcrypt.genSaltSync(10);
    const hash = bcrypt.hashSync(newPassword, salt);

    // Atualiza a senha no banco e LIMPA o token para ele não ser usado de novo
    const updateQuery = `
            UPDATE users 
            SET password_hash = ?, reset_password_token = NULL, reset_password_expires = NULL,
                token_version = token_version + 1
            WHERE id = ?
        `;
    await db.execute(updateQuery, [hash, userId]);

    res.json({
      // token_version + 1: quem estava logado com a senha antiga (inclusive
      // um invasor) é desconectado em todos os aparelhos.
      message: "Senha redefinida com sucesso! Você já pode fazer login.",
    });
  } catch (error) {
    console.error("Erro ao redefinir senha:", error);
    res.status(500).json({ error: "Erro interno no servidor." });
  }
};

// 6. SAIR DE TODOS OS APARELHOS (2026-12-09)
// Incrementa token_version: todo token emitido antes para de valer, inclusive
// o deste aparelho (o front limpa a sessão e volta pro login).
exports.logoutAll = async (req, res) => {
  try {
    await db.execute("UPDATE users SET token_version = token_version + 1 WHERE id = ?", [req.user.id]);
    res.json({ message: "Você saiu de todos os aparelhos." });
  } catch (error) {
    console.error("Erro ao sair de todos os aparelhos:", error);
    res.status(500).json({ message: "Erro interno no servidor." });
  }
};
