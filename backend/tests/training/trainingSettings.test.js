// Configuração do treino do dia por clube (2026-12-15): pedir handicap e
// categorias do ranking. Inclui isolamento: o que o admin do clube A muda não
// afeta o clube B.
const db = require("../../db");
const { api } = require("../helpers/http");
const { IDS, HOSTS, resetDb } = require("../helpers/fixtures");

const DEFAULT = [
  "ABSOLUTO",
  "Masculino Gross (M0)", "Masculino Net (M1) - 0 a 8.5", "Masculino Net (M2) - 8.6 a 14.0",
  "Masculino Net (M3) - 14.1 a 22.1", "Masculino Net (M4) - 22.2 a 36.4",
  "Feminino Gross (F0)", "Feminino Net (F1) - 0 a 16.1", "Feminino Net (F2) - 16.1 a 23.7",
  "Feminino Net (F3) - 23.8 a 36.4",
];

beforeEach(resetDb);

describe("configuração do treino (admin)", () => {
  test("clube que nunca configurou: pede handicap e mostra as categorias de sempre", async () => {
    const res = await api(HOSTS.clubA, IDS.adminA).get("/api/admin/training-settings").expect(200);
    expect(res.body.ask_handicap).toBe(true);
    expect(res.body.categories).toEqual(DEFAULT);
    expect(res.body.options.find((o) => o.key === "Masculino Net (M1) - 0 a 8.5").needs_handicap).toBe(true);
    expect(res.body.options.find((o) => o.key === "Masculino").needs_handicap).toBe(false);

    const group = await api(HOSTS.clubA, IDS.playerA).get(`/api/training/group/${IDS.trainingA}`).expect(200);
    expect(group.body.ask_handicap).toBe(true);
    const rank = await api(HOSTS.clubA, IDS.playerA).get("/api/training/ranking/daily").expect(200);
    expect(rank.body.categories).toEqual(DEFAULT);
  });

  test("sem handicap: treino começa direto e o ranking esconde as categorias Net", async () => {
    await api(HOSTS.clubA, IDS.adminA).put("/api/admin/training-settings")
      .send({ ask_handicap: false, categories: ["Feminino", "ABSOLUTO", "Masculino", "Masculino Net (M1) - 0 a 8.5"] })
      .expect(200);

    const group = await api(HOSTS.clubA, IDS.playerA).get(`/api/training/group/${IDS.trainingA}`).expect(200);
    expect(group.body.ask_handicap).toBe(false);

    const rank = await api(HOSTS.clubA, IDS.playerA).get("/api/training/ranking/daily").expect(200);
    // ordem canônica; M1 guardada mas escondida enquanto o handicap está desligado
    expect(rank.body.categories).toEqual(["ABSOLUTO", "Masculino", "Feminino"]);

    const cfg = await api(HOSTS.clubA, IDS.adminA).get("/api/admin/training-settings").expect(200);
    expect(cfg.body.categories).toContain("Masculino Net (M1) - 0 a 8.5");

    // religar o handicap devolve a M1 ao ranking
    await api(HOSTS.clubA, IDS.adminA).put("/api/admin/training-settings").send({ ask_handicap: true }).expect(200);
    const rank2 = await api(HOSTS.clubA, IDS.playerA).get("/api/training/ranking/daily").expect(200);
    expect(rank2.body.categories).toEqual(["ABSOLUTO", "Masculino", "Feminino", "Masculino Net (M1) - 0 a 8.5"]);
  });

  test("valores inválidos são recusados", async () => {
    const put = (body) => api(HOSTS.clubA, IDS.adminA).put("/api/admin/training-settings").send(body);
    await put({ categories: [] }).expect(400);
    await put({ categories: ["Inventada"] }).expect(400);
    await put({ categories: "ABSOLUTO" }).expect(400);
    await put({ ask_handicap: "nao" }).expect(400);
    await put({}).expect(400);
  });

  test("jogador não altera a configuração", async () => {
    await api(HOSTS.clubA, IDS.playerA).get("/api/admin/training-settings").expect(403);
    await api(HOSTS.clubA, IDS.playerA).put("/api/admin/training-settings").send({ ask_handicap: false }).expect(403);
  });
});

describe("isolamento entre clubes", () => {
  test("mudança do clube A não afeta o clube B", async () => {
    await api(HOSTS.clubA, IDS.adminA).put("/api/admin/training-settings")
      .send({ ask_handicap: false, categories: ["ABSOLUTO"] }).expect(200);

    const b = await api(HOSTS.clubB, IDS.adminB).get("/api/admin/training-settings").expect(200);
    expect(b.body.ask_handicap).toBe(true);
    expect(b.body.categories).toEqual(DEFAULT);

    const groupB = await api(HOSTS.clubB, IDS.playerB).get(`/api/training/group/${IDS.trainingB}`).expect(200);
    expect(groupB.body.ask_handicap).toBe(true);
  });

  test("admin do clube A não muda o clube B apontando para o domínio dele", async () => {
    await api(HOSTS.clubB, IDS.adminA).put("/api/admin/training-settings").send({ ask_handicap: false }).expect(403);
    const [[row]] = await db.query("SELECT training_ask_handicap FROM clubs WHERE id = ?", [IDS.clubB]);
    expect(Number(row.training_ask_handicap)).toBe(1);
  });
});
