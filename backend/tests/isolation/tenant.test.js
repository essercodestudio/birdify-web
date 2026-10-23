// Isolamento entre clubes — comportamento que JÁ funciona e não pode regredir.
const { api } = require("../helpers/http");
const { IDS, HOSTS, resetDb } = require("../helpers/fixtures");

beforeAll(resetDb);

describe("resolução do clube (Detetive de Domínios)", () => {
  test("Host do clube A resolve clube A", async () => {
    const res = await api(HOSTS.clubA).get("/api/theme");
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(IDS.clubA);
  });

  test("Host do clube B resolve clube B", async () => {
    const res = await api(HOSTS.clubB).get("/api/theme");
    expect(res.body.id).toBe(IDS.clubB);
  });

  test("Host desconhecido cai no clube 1 (fallback)", async () => {
    const res = await api(HOSTS.unknown).get("/api/theme");
    expect(res.body.id).toBe(IDS.clubFallback);
  });

  test("em produção, Origin forjado NÃO troca o clube", async () => {
    const prev = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try {
      const res = await api(HOSTS.clubA)
        .get("/api/theme")
        .set("Origin", `http://${HOSTS.clubB}`);
      expect(res.body.id).toBe(IDS.clubA);
    } finally {
      process.env.NODE_ENV = prev;
    }
  });
});

describe("admin só administra o próprio clube", () => {
  test("admin A no domínio A acessa /api/admin/club", async () => {
    const res = await api(HOSTS.clubA, IDS.adminA).get("/api/admin/club");
    expect(res.status).toBe(200);
  });

  test("admin A no domínio B recebe 403", async () => {
    const res = await api(HOSTS.clubB, IDS.adminA).get("/api/admin/club");
    expect(res.status).toBe(403);
  });

  test("jogador recebe 403 em rota admin", async () => {
    const res = await api(HOSTS.clubA, IDS.playerA).get("/api/admin/club");
    expect(res.status).toBe(403);
  });

  test("sem token recebe 401", async () => {
    const res = await api(HOSTS.clubA).get("/api/admin/club");
    expect(res.status).toBe(401);
  });
});

describe("listagens filtram pelo clube do domínio", () => {
  test("torneios do domínio A não incluem torneio de B", async () => {
    const res = await api(HOSTS.clubA, IDS.playerA).get("/api/tournaments/list");
    expect(res.status).toBe(200);
    const ids = res.body.map((t) => t.id);
    expect(ids).toContain(IDS.tournamentA);
    expect(ids).not.toContain(IDS.tournamentB);
  });

  test("campos do domínio A não incluem campo de B", async () => {
    const res = await api(HOSTS.clubA, IDS.playerA).get("/api/courses/list");
    expect(res.status).toBe(200);
    const ids = res.body.map((c) => c.id);
    expect(ids).toContain(IDS.courseA);
    expect(ids).not.toContain(IDS.courseB);
  });

  test("torneio de B pedido pelo ID no domínio A não é retornado", async () => {
    const res = await api(HOSTS.clubA, IDS.playerA).get(`/api/tournaments/${IDS.tournamentB}`);
    expect([403, 404]).toContain(res.status);
  });

  test("admin A não altera status de torneio de B", async () => {
    const res = await api(HOSTS.clubA, IDS.adminA)
      .put(`/api/tournaments/status/${IDS.tournamentB}`)
      .send({ status: "concluido" });
    expect([403, 404]).toContain(res.status);
  });
});
