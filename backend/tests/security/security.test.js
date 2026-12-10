// Auditoria de segurança (2026-12-09).
// Cobre: login sem revelar quem tem conta; "esqueci a senha" com resposta
// igual e código guardado só como hash; regra mínima de senha; revogação de
// sessão (token_version); role lido do banco; upload que só aceita imagem de
// verdade.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const request = require("supertest");

const sent = [];
jest.mock("nodemailer", () => ({
  createTransport: () => ({ sendMail: async (m) => { sent.push(m); return {}; } }),
}));

const db = require("../../db");
const { api, app, setRole } = require("../helpers/http");
const { IDS, HOSTS, resetDb } = require("../helpers/fixtures");

const USER = 50;
const PASS = "Senha-forte-2026";
const sha = (t) => crypto.createHash("sha256").update(t).digest("hex");
const sign = (payload) => jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: "5m" });
const asHost = (r) => r.set("Host", HOSTS.clubA);

beforeEach(async () => {
  await resetDb();
  sent.length = 0;
  await db.query(
    "INSERT INTO users (id, name, email, password_hash, role, gender) VALUES (?, 'Seguro', 'seguro@teste.com', ?, 'PLAYER', 'M')",
    [USER, bcrypt.hashSync(PASS, 4)],
  );
  setRole(USER, "PLAYER");
});

describe("login", () => {
  test("e-mail inexistente e senha errada respondem igual", async () => {
    const a = await asHost(request(app).post("/api/auth/login")).send({ email: "naoexiste@teste.com", password: "qualquer-coisa" });
    const b = await asHost(request(app).post("/api/auth/login")).send({ email: "seguro@teste.com", password: "errada-errada" });
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(a.body.message).toBe(b.body.message);
  });

  test("login certo devolve token com a versão da sessão", async () => {
    const res = await asHost(request(app).post("/api/auth/login")).send({ email: "seguro@teste.com", password: PASS }).expect(200);
    expect(jwt.decode(res.body.token).tv).toBe(0);
  });
});

describe("limite de tentativas por pessoa (trust proxy)", () => {
  test("um IP bloqueado não trava o login dos outros", async () => {
    const tentar = (ip, password) =>
      asHost(request(app).post("/api/auth/login")).set("X-Forwarded-For", ip).send({ email: "seguro@teste.com", password });
    for (let i = 0; i < 20; i++) await tentar("203.0.113.7", "errada-errada");
    const bloqueado = await tentar("203.0.113.7", "errada-errada");
    expect(bloqueado.status).toBe(429);
    expect(bloqueado.body.message).toMatch(/Aguarde/);
    // outra pessoa (outro IP) entra normalmente
    await tentar("198.51.100.9", PASS).expect(200);
  });
});

describe("cadastro", () => {
  test("senha curta ou óbvia é recusada", async () => {
    const base = { name: "Novo", email: "novo@teste.com", gender: "M" };
    const r1 = await asHost(request(app).post("/api/auth/register")).send({ ...base, password: "1234567" });
    expect(r1.status).toBe(400);
    const r2 = await asHost(request(app).post("/api/auth/register")).send({ ...base, password: "12345678" });
    expect(r2.status).toBe(400);
    await asHost(request(app).post("/api/auth/register")).send({ ...base, password: "uma-senha-boa" }).expect(201);
  });
});

describe("esqueci a senha", () => {
  test("mesma resposta exista ou não a conta; banco guarda só o hash", async () => {
    const a = await asHost(request(app).post("/api/auth/forgot-password")).send({ email: "naoexiste@teste.com" });
    const b = await asHost(request(app).post("/api/auth/forgot-password")).send({ email: "seguro@teste.com" });
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(a.body).toEqual(b.body);

    // envio é em segundo plano
    await new Promise((r) => setTimeout(r, 200));
    expect(sent).toHaveLength(1);
    const code = sent[0].html.match(/reset-password\/([0-9a-f]+)/)[1];
    const [[row]] = await db.query("SELECT reset_password_token FROM users WHERE id = ?", [USER]);
    expect(row.reset_password_token).toBe(sha(code));
    expect(row.reset_password_token).not.toBe(code);
  });

  test("redefinir com o código derruba as sessões antigas", async () => {
    const code = "a".repeat(64);
    await db.query(
      "UPDATE users SET reset_password_token = ?, reset_password_expires = DATE_ADD(NOW(), INTERVAL 1 HOUR) WHERE id = ?",
      [sha(code), USER],
    );
    const old = sign({ id: USER, role: "PLAYER", tv: 0 });
    await asHost(request(app).get("/api/users/me/profile")).set("Authorization", `Bearer ${old}`).expect(200);

    // código em texto puro no banco não funciona (só o hash vale)
    await asHost(request(app).post("/api/auth/reset-password")).send({ token: sha(code), newPassword: "nova-senha-boa" }).expect(400);
    // senha fraca é recusada
    await asHost(request(app).post("/api/auth/reset-password")).send({ token: code, newPassword: "123" }).expect(400);

    await asHost(request(app).post("/api/auth/reset-password")).send({ token: code, newPassword: "nova-senha-boa" }).expect(200);
    await asHost(request(app).get("/api/users/me/profile")).set("Authorization", `Bearer ${old}`).expect(401);
    // código não serve duas vezes
    await asHost(request(app).post("/api/auth/reset-password")).send({ token: code, newPassword: "outra-senha-boa" }).expect(400);
  });
});

describe("sessão", () => {
  test("sair de todos os aparelhos invalida tokens anteriores", async () => {
    const t = sign({ id: USER, role: "PLAYER", tv: 0 });
    await asHost(request(app).post("/api/auth/logout-all")).set("Authorization", `Bearer ${t}`).expect(200);
    await asHost(request(app).get("/api/users/me/profile")).set("Authorization", `Bearer ${t}`).expect(401);
    const novo = sign({ id: USER, role: "PLAYER", tv: 1 });
    await asHost(request(app).get("/api/users/me/profile")).set("Authorization", `Bearer ${novo}`).expect(200);
  });

  test("token antigo sem versão continua valendo (deploy não desloga ninguém)", async () => {
    await api(HOSTS.clubA, USER).get("/api/users/me/profile").expect(200);
  });

  test("admin rebaixado perde o painel na hora, mesmo com token de ADMIN", async () => {
    const t = sign({ id: IDS.adminA, role: "ADMIN" });
    await asHost(request(app).get("/api/admin/dashboard")).set("Authorization", `Bearer ${t}`).expect(200);
    await db.query("UPDATE users SET role = 'PLAYER' WHERE id = ?", [IDS.adminA]);
    const res = await asHost(request(app).get("/api/admin/dashboard")).set("Authorization", `Bearer ${t}`);
    expect(res.status).toBe(403);
  });

  test("conta apagada não usa mais o token", async () => {
    const t = sign({ id: USER, role: "PLAYER" });
    await db.query("DELETE FROM users WHERE id = ?", [USER]);
    await asHost(request(app).get("/api/users/me/profile")).set("Authorization", `Bearer ${t}`).expect(401);
  });
});

describe("upload de foto", () => {
  const avatars = path.join(__dirname, "..", "..", "public", "uploads", "avatars");
  const PNG = Buffer.from(
    "89504e470d0a1a0a0000000d4948445200000001000000010806000000" +
    "1f15c4890000000d49444154789c6300010000000500010d0a2db40000000049454e44ae426082",
    "hex",
  );
  let before;
  beforeEach(() => { before = new Set(fs.existsSync(avatars) ? fs.readdirSync(avatars) : []); });
  afterEach(() => {
    for (const f of fs.readdirSync(avatars)) if (!before.has(f)) fs.unlinkSync(path.join(avatars, f));
  });
  const created = () => fs.readdirSync(avatars).filter((f) => !before.has(f));

  test("HTML disfarçado de imagem é recusado e não fica salvo", async () => {
    const res = await api(HOSTS.clubA, USER).post("/api/users/me/photo")
      .attach("photo", Buffer.from("<script>alert(1)</script>"), { filename: "foto.html", contentType: "image/png" });
    expect(res.status).toBe(400);
    expect(created()).toEqual([]);
  });

  test("SVG é recusado (pode carregar script)", async () => {
    const res = await api(HOSTS.clubA, USER).post("/api/users/me/photo")
      .attach("photo", Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), { filename: "a.svg", contentType: "image/svg+xml" });
    expect(res.status).toBe(400);
    expect(created()).toEqual([]);
  });

  test("PNG de verdade com nome .html é salvo como .png", async () => {
    await api(HOSTS.clubA, USER).post("/api/users/me/photo")
      .attach("photo", PNG, { filename: "foto.html", contentType: "image/png" })
      .expect(200);
    const files = created();
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(/\.png$/);
  });
});
