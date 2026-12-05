// Onda 0 (2026-11-30): segurança entre clubes e validações do treino do dia,
// mais a T1 de torneios (reabrir, score só do próprio grupo, handicap do grupo).
const db = require("../../db");
const { api } = require("../helpers/http");
const { IDS, HOSTS, resetDb } = require("../helpers/fixtures");

beforeEach(resetDb);

const setTraining = (id, status) =>
  db.query("UPDATE training_groups SET status = ? WHERE id = ?", [status, id]);

describe("treino do dia — ranking e leitura", () => {
  test("ranking do dia completo (gênero e handicap) exige login", async () => {
    const res = await api(HOSTS.clubA).get("/api/training/ranking/daily");
    expect(res.status).toBe(401);
  });

  test("ranking público não expõe gênero nem handicap", async () => {
    const res = await api(HOSTS.clubA).get("/api/training/ranking/daily/public");
    expect(res.status).toBe(200);
    for (const r of res.body.ranking || []) {
      expect(r).not.toHaveProperty("gender");
      expect(r).not.toHaveProperty("handicap");
    }
  });

  test("jogador lê scores de treino do próprio clube", async () => {
    const res = await api(HOSTS.clubB, IDS.playerB2).get(`/api/training/scores/${IDS.trainingB}`);
    expect(res.status).toBe(200);
    expect(res.body.length).toBeGreaterThan(0);
  });

  test("grupo atual vem do login, não do user_id da URL", async () => {
    await setTraining(IDS.trainingB, "ativo");
    await db.query("UPDATE training_groups SET created_at = NOW() WHERE id = ?", [IDS.trainingB]);
    const res = await api(HOSTS.clubB, IDS.playerB2).get(`/api/training/current?user_id=${IDS.playerA}`);
    expect(res.status).toBe(200);
    expect(res.body.group_id).toBe(IDS.trainingB);
  });
});

describe("treino do dia — marcar score", () => {
  const save = (host, caller, body) => api(host, caller).post("/api/training/score").send(body);

  test("não grava score em treino finalizado", async () => {
    const res = await save(HOSTS.clubB, IDS.playerB, { group_id: IDS.trainingB, user_id: IDS.playerB, hole_number: 4, strokes: 4 });
    expect(res.status).toBe(409);
  });

  test("grava score em treino em andamento", async () => {
    await setTraining(IDS.trainingB, "ativo");
    const res = await save(HOSTS.clubB, IDS.playerB, { group_id: IDS.trainingB, user_id: IDS.playerB2, hole_number: 4, strokes: 5 });
    expect(res.status).toBe(200);
  });

  test("não grava score de quem não está no treino", async () => {
    await setTraining(IDS.trainingB, "ativo");
    const res = await save(HOSTS.clubB, IDS.playerB, { group_id: IDS.trainingB, user_id: IDS.playerA, hole_number: 4, strokes: 5 });
    expect(res.status).toBe(400);
  });

  test("não grava score em treino de outro clube", async () => {
    await setTraining(IDS.trainingB, "ativo");
    const res = await save(HOSTS.clubA, IDS.playerB, { group_id: IDS.trainingB, user_id: IDS.playerB, hole_number: 4, strokes: 5 });
    expect(res.status).toBe(404);
  });

  test.each([[0], [21], [2.5]])("rejeita tacadas inválidas (%p)", async (strokes) => {
    await setTraining(IDS.trainingB, "ativo");
    const res = await save(HOSTS.clubB, IDS.playerB, { group_id: IDS.trainingB, user_id: IDS.playerB, hole_number: 4, strokes });
    expect(res.status).toBe(400);
  });

  test.each([[0], [19]])("rejeita buraco fora do campo (%p)", async (hole_number) => {
    await setTraining(IDS.trainingB, "ativo");
    const res = await save(HOSTS.clubB, IDS.playerB, { group_id: IDS.trainingB, user_id: IDS.playerB, hole_number, strokes: 4 });
    expect(res.status).toBe(400);
  });
});

describe("treino do dia — criar e finalizar", () => {
  test("não cria treino com campo de outro clube", async () => {
    const res = await api(HOSTS.clubA, IDS.playerA).post("/api/training/create").send({ course_id: IDS.courseB });
    expect(res.status).toBe(400);
  });

  test("cria treino com campo do próprio clube", async () => {
    const res = await api(HOSTS.clubA, IDS.playerA).post("/api/training/create").send({ course_id: IDS.courseA });
    expect(res.status).toBe(200);
  });

  test("treino cancelado não pode ser finalizado", async () => {
    await setTraining(IDS.trainingA, "cancelado");
    const res = await api(HOSTS.clubA, IDS.playerA).post("/api/training/finish").send({ group_id: IDS.trainingA });
    expect(res.status).toBe(409);
    const [[g]] = await db.query("SELECT status FROM training_groups WHERE id = ?", [IDS.trainingA]);
    expect(g.status).toBe("cancelado");
  });
});

describe("admin — leitura correta", () => {
  test("painel conta torneios futuros abertos", async () => {
    await db.query("UPDATE tournaments SET start_date = NOW() + INTERVAL 10 DAY WHERE id = ?", [IDS.tournamentA]);
    const res = await api(HOSTS.clubA, IDS.adminA).get("/api/admin/dashboard");
    expect(res.status).toBe(200);
    const body = JSON.stringify(res.body);
    expect(body).toMatch(/"torneios_futuros":1/);
  });

  test("admin A altera buracos do próprio campo", async () => {
    const holeA = IDS.courseA * 100 + 1;
    const res = await api(HOSTS.clubA, IDS.adminA).post("/api/courses/update-holes").send({
      holes: [{ id: holeA, par: 5, yards_white: 400, yards_yellow: null, yards_blue: null, yards_red: null }],
    });
    expect(res.status).toBe(200);
  });
});

// ---------- T1: torneios ----------
const P40 = 40, P41 = 41;
async function tournamentGroups() {
  await db.query(
    `INSERT INTO users (id, name, email, password_hash, role, gender) VALUES
       (?, 'Jogador 40', 'p40@test', 'x', 'PLAYER', 'M'), (?, 'Jogador 41', 'p41@test', 'x', 'PLAYER', 'M')`,
    [P40, P41]
  );
  const [g1] = await db.query(
    "INSERT INTO tournament_groups (tournament_id, round_number, group_name, access_code) VALUES (?, 1, 'G1', 'G1A')",
    [IDS.tournamentA]
  );
  const [g2] = await db.query(
    "INSERT INTO tournament_groups (tournament_id, round_number, group_name, access_code) VALUES (?, 1, 'G2', 'G2A')",
    [IDS.tournamentA]
  );
  await db.query("INSERT INTO group_players (group_id, user_id) VALUES (?, ?), (?, ?), (?, ?)", [
    g1.insertId, IDS.playerA, g1.insertId, P40, g2.insertId, P41,
  ]);
  return { g1: g1.insertId, g2: g2.insertId };
}

describe("T1 — torneio: score e handicap só do próprio grupo", () => {
  const save = (caller, body) =>
    api(HOSTS.clubA, caller).post("/api/scores/save").send({ tournament_id: IDS.tournamentA, round_number: 1, ...body });

  test("marca o score de quem está no mesmo grupo", async () => {
    await tournamentGroups();
    const res = await save(IDS.playerA, { user_id: P40, hole_number: 1, strokes: 4 });
    expect(res.status).toBe(200);
  });

  test("não marca score de jogador de outro grupo", async () => {
    await tournamentGroups();
    const res = await save(IDS.playerA, { user_id: P41, hole_number: 1, strokes: 4 });
    expect(res.status).toBe(403);
  });

  test("rejeita buraco fora do campo", async () => {
    await tournamentGroups();
    const res = await save(IDS.playerA, { user_id: P40, hole_number: 19, strokes: 4 });
    expect(res.status).toBe(400);
  });

  test("torneio concluído não aceita score", async () => {
    await tournamentGroups();
    await db.query("UPDATE tournaments SET status = 'concluido' WHERE id = ?", [IDS.tournamentA]);
    const res = await save(IDS.playerA, { user_id: IDS.playerA, hole_number: 1, strokes: 4 });
    expect(res.status).toBe(409);
  });

  test("só quem está no grupo salva os handicaps do grupo", async () => {
    const { g1 } = await tournamentGroups();
    const fora = await api(HOSTS.clubA, P41).put("/api/groups/save-handicaps")
      .send({ group_id: g1, players_data: [{ user_id: P40, handicap: 30 }] });
    expect(fora.status).toBe(403);
    const dentro = await api(HOSTS.clubA, P40).put("/api/groups/save-handicaps")
      .send({ group_id: g1, players_data: [{ user_id: P40, handicap: 12.5 }] });
    expect(dentro.status).toBe(200);
  });

  test("handicap fora de 0 a 54 é recusado", async () => {
    const { g1 } = await tournamentGroups();
    const res = await api(HOSTS.clubA, P40).put("/api/groups/save-handicaps")
      .send({ group_id: g1, players_data: [{ user_id: P40, handicap: 80 }] });
    expect(res.status).toBe(400);
  });

  test("admin conclui e reabre o torneio", async () => {
    const put = (status) => api(HOSTS.clubA, IDS.adminA).put(`/api/tournaments/status/${IDS.tournamentA}`).send({ status });
    expect((await put("concluido")).status).toBe(200);
    expect((await put("OPEN")).status).toBe(200);
    expect((await put("qualquer")).status).toBe(400);
  });
});
