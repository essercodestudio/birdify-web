// Super Admin da plataforma (fase 3, 2026-12-05).
// Regras: só quem está em platform_admins usa /api/platform; clube bloqueado
// responde 423 com a mensagem do Super Admin (menos tema/login/plataforma e o
// próprio Super Admin); Super Admin entra no painel de qualquer clube; admin
// do clube não altera mais a identidade visual; conta de jogador não vira admin.
const db = require("../../db");
const { api, setRole } = require("../helpers/http");
const { IDS, HOSTS, resetDb } = require("../helpers/fixtures");

const SUPER = 40;

beforeEach(async () => {
  await resetDb();
  await db.query(
    "INSERT INTO users (id, name, email, password_hash, role) VALUES (?, 'Dono', 'dono@test', 'x', 'ADMIN')",
    [SUPER],
  );
  await db.query("INSERT INTO platform_admins (user_id) VALUES (?)", [SUPER]);
  setRole(SUPER, "ADMIN");
});

describe("acesso ao /api/platform", () => {
  test("jogador e admin de clube recebem 403", async () => {
    await api(HOSTS.clubA, IDS.playerA).get("/api/platform/clubs").expect(403);
    await api(HOSTS.clubA, IDS.adminA).get("/api/platform/clubs").expect(403);
    await api(HOSTS.clubA).get("/api/platform/clubs").expect(401);
  });

  test("Super Admin lista todos os clubes com contagens", async () => {
    const res = await api(HOSTS.clubA, SUPER).get("/api/platform/clubs").expect(200);
    const ids = res.body.map((c) => c.id).sort();
    expect(ids).toEqual([IDS.clubFallback, IDS.clubA, IDS.clubB].sort());
    const a = res.body.find((c) => c.id === IDS.clubA);
    expect(a.admins).toBe(1);
    expect(typeof a.players).toBe("number");
  });

  test("overview responde números", async () => {
    const res = await api(HOSTS.clubA, SUPER).get("/api/platform/overview").expect(200);
    expect(res.body.clubs.total).toBe(3);
  });
});

describe("bloqueio de clube", () => {
  test("bloqueado: API do clube responde 423 com a mensagem; outro clube segue normal", async () => {
    await api(HOSTS.clubA, SUPER)
      .post(`/api/platform/clubs/${IDS.clubB}/block`)
      .send({ message: "Pagamento pendente. Fale com o Birdify." })
      .expect(200);

    const r = await api(HOSTS.clubB, IDS.playerB).get("/api/tournaments/list").expect(423);
    expect(r.body.code).toBe("CLUB_BLOCKED");
    expect(r.body.message).toBe("Pagamento pendente. Fale com o Birdify.");
    await api(HOSTS.clubB, IDS.adminB).get("/api/admin/dashboard").expect(423);

    const theme = await api(HOSTS.clubB).get("/api/theme").expect(200);
    expect(theme.body.blocked).toBe(true);
    expect(theme.body.block_message).toBe("Pagamento pendente. Fale com o Birdify.");

    // Clube A não é afetado
    await api(HOSTS.clubA, IDS.playerA).get("/api/tournaments/list").expect(200);
    // Super Admin continua entrando no clube bloqueado
    await api(HOSTS.clubB, SUPER).get("/api/admin/dashboard").expect(200);
  });

  test("desbloquear libera de novo", async () => {
    await api(HOSTS.clubA, SUPER).post(`/api/platform/clubs/${IDS.clubB}/block`).send({ message: "Travado por teste." }).expect(200);
    await api(HOSTS.clubA, SUPER).post(`/api/platform/clubs/${IDS.clubB}/unblock`).expect(200);
    await api(HOSTS.clubB, IDS.playerB).get("/api/tournaments/list").expect(200);
  });

  test("clube padrão não pode ser bloqueado e mensagem é obrigatória", async () => {
    await api(HOSTS.clubA, SUPER).post(`/api/platform/clubs/${IDS.clubFallback}/block`).send({ message: "qualquer coisa" }).expect(400);
    await api(HOSTS.clubA, SUPER).post(`/api/platform/clubs/${IDS.clubB}/block`).send({ message: "" }).expect(400);
  });

  test("bloqueio fica no log de auditoria", async () => {
    await api(HOSTS.clubA, SUPER).post(`/api/platform/clubs/${IDS.clubB}/block`).send({ message: "Travado por teste." }).expect(200);
    const [rows] = await db.query("SELECT action FROM platform_audit_log WHERE club_id = ?", [IDS.clubB]);
    expect(rows.map((r) => r.action)).toContain("club.block");
  });
});

describe("identidade visual e admins", () => {
  test("admin do clube não altera mais o visual; Super Admin altera", async () => {
    await api(HOSTS.clubA, IDS.adminA).put("/api/admin/club").send({ primary_color: "#ff0000" }).expect(403);
    await api(HOSTS.clubA, SUPER)
      .put(`/api/platform/clubs/${IDS.clubA}`)
      .send({ primary_color: "#2563eb", theme_mode: "light" })
      .expect(200);
    const theme = await api(HOSTS.clubA).get("/api/theme").expect(200);
    expect(theme.body.primary_color).toBe("#2563eb");
    expect(theme.body.theme_mode).toBe("light");
  });

  test("Super Admin entra no painel de qualquer clube; /admin/me reconhece", async () => {
    await api(HOSTS.clubB, SUPER).get("/api/admin/club").expect(200);
    const me = await api(HOSTS.clubB, SUPER).get("/api/admin/me").expect(200);
    expect(me.body.isAdminOfCurrentClub).toBe(true);
    expect(me.body.isPlatformAdmin).toBe(true);
  });

  test("conta de jogador não vira admin; conta nova é criada e vinculada", async () => {
    await db.query("INSERT INTO users (id, name, email, password_hash, role) VALUES (41, 'Jog', 'jog@clube.test', 'x', 'PLAYER')");
    await api(HOSTS.clubA, SUPER).post(`/api/platform/clubs/${IDS.clubA}/admins`).send({ email: "jog@clube.test" }).expect(409);
    await api(HOSTS.clubA, SUPER)
      .post(`/api/platform/clubs/${IDS.clubA}/admins`)
      .send({ email: "novo.admin@clube.test", name: "Novo Admin", password: "segredo1" })
      .expect(201);
    const [[u]] = await db.query("SELECT id, role FROM users WHERE email = 'novo.admin@clube.test'");
    expect(u.role).toBe("ADMIN");
    setRole(u.id, "ADMIN");
    await api(HOSTS.clubA, u.id).get("/api/admin/club").expect(200);
    await api(HOSTS.clubB, u.id).get("/api/admin/club").expect(403);
  });

  test("criar clube valida endereço e não aceita duplicado", async () => {
    await api(HOSTS.clubA, SUPER).post("/api/platform/clubs").send({ name: "Novo", domain: "não é domínio" }).expect(400);
    await api(HOSTS.clubA, SUPER).post("/api/platform/clubs").send({ name: "Novo", domain: HOSTS.clubA }).expect(409);
    const r = await api(HOSTS.clubA, SUPER).post("/api/platform/clubs").send({ name: "Clube Novo", domain: "novo.birdify.test" }).expect(201);
    const det = await api(HOSTS.clubA, SUPER).get(`/api/platform/clubs/${r.body.id}`).expect(200);
    expect(det.body.club.domain).toBe("novo.birdify.test");
    expect(det.body.billing.payment_status).toBe("em_dia");
  });
});

describe("assinatura", () => {
  test("vencimento passado marca inadimplente; pagamento com 'avançar' volta pra em dia", async () => {
    await api(HOSTS.clubA, SUPER)
      .put(`/api/platform/clubs/${IDS.clubA}/billing`)
      .send({ plan_name: "Pro", monthly_price: 490, next_due_date: "2026-01-10", payment_status: "pendente" })
      .expect(200);
    let list = await api(HOSTS.clubA, SUPER).get("/api/platform/clubs").expect(200);
    expect(list.body.find((c) => c.id === IDS.clubA).overdue).toBe(true);

    await api(HOSTS.clubA, SUPER)
      .post(`/api/platform/clubs/${IDS.clubA}/payments`)
      .send({ reference_month: "2026-01", amount: 490, paid_at: "2026-01-12", advance_due: true })
      .expect(201);
    const det = await api(HOSTS.clubA, SUPER).get(`/api/platform/clubs/${IDS.clubA}`).expect(200);
    expect(det.body.billing.payment_status).toBe("em_dia");
    expect(det.body.payments).toHaveLength(1);
  });
});

describe("jogadores cadastrados", () => {
  test("cadastro grava o clube do domínio; painel lista e resume por clube", async () => {
    await api(HOSTS.clubB)
      .post("/api/auth/register")
      .send({ name: "Novo Jogador", email: "novo.jogador@clube.test", password: "segredo1", gender: "M" })
      .expect(201);
    const [[u]] = await db.query("SELECT signup_club_id, signup_club_source FROM users WHERE email = 'novo.jogador@clube.test'");
    expect(u.signup_club_id).toBe(IDS.clubB);
    expect(u.signup_club_source).toBe("cadastro");

    const all = await api(HOSTS.clubA, SUPER).get("/api/platform/players").expect(200);
    expect(all.body.total).toBeGreaterThanOrEqual(4);
    const b = all.body.summary.find((s) => s.club_id === IDS.clubB);
    expect(b.n).toBeGreaterThanOrEqual(1);

    const onlyB = await api(HOSTS.clubA, SUPER).get(`/api/platform/players?club=${IDS.clubB}&q=novo.jogador`).expect(200);
    expect(onlyB.body.total).toBe(1);
    expect(onlyB.body.players[0].signup_club_domain).toBe(HOSTS.clubB);

    const list = await api(HOSTS.clubA, SUPER).get("/api/platform/clubs").expect(200);
    expect(list.body.find((c) => c.id === IDS.clubB).signups).toBe(1);
  });

  test("lista de jogadores é só do Super Admin", async () => {
    await api(HOSTS.clubA, IDS.adminA).get("/api/platform/players").expect(403);
  });
});
