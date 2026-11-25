// Meu desempenho — análise completa (Onda 4, 2026-11-24).
// Dados montados à mão no campo A (18 buracos, todos par 4):
//   - fixture trainingA: jogador A com 3 buracos de 4 tacadas (rodada incompleta)
//   - rodada R1: 18 buracos de 4 → 72 (E)
//   - rodada R2: B1=3 (birdie), B2=5 (bogey), B10=6 (duplo), resto 4 → 74 (+2)
//   - rodada pendente (não confirmada): 18 buracos de 3 → NÃO pode contar
const db = require("../../db");
const { api } = require("../helpers/http");
const { IDS, HOSTS, resetDb } = require("../helpers/fixtures");

let seq = 0;
async function round(strokesByHole, status = "confirmado") {
  seq += 1;
  const [g] = await db.query(
    `INSERT INTO training_groups (club_id, creator_id, course_id, group_name, access_code, starting_hole, status, created_at)
     VALUES (?, ?, ?, 'Treino', ?, 1, 'finalizado', NOW() - INTERVAL ? HOUR)`,
    [IDS.clubA, IDS.playerA, IDS.courseA, `P${seq}`, 10 - seq],
  );
  await db.query(
    "INSERT INTO training_participants (group_id, user_id, confirmation_status) VALUES (?, ?, ?)",
    [g.insertId, IDS.playerA, status],
  );
  const rows = [];
  for (let h = 1; h <= 18; h++) rows.push([g.insertId, IDS.playerA, h, strokesByHole(h)]);
  await db.query("INSERT INTO training_scores (group_id, user_id, hole_number, strokes) VALUES ?", [rows]);
}

beforeAll(async () => {
  await resetDb();
  await round(() => 4);
  await round((h) => ({ 1: 3, 2: 5, 10: 6 }[h] || 4));
  await round(() => 3, "pendente");
});

describe("análise completa de desempenho", () => {
  let body;
  beforeAll(async () => {
    const res = await api(HOSTS.clubA, IDS.playerA).get("/api/players/me/performance?period=all");
    expect(res.status).toBe(200);
    body = res.body;
  });

  test("resumo conta só rodadas confirmadas e calcula média e melhor rodada de 18 buracos", () => {
    expect(body.summary.rounds).toBe(3); // trainingA (3 buracos) + R1 + R2
    expect(body.summary.full_rounds).toBe(2);
    expect(body.summary.avg_gross).toBe(73);
    expect(body.summary.avg_to_par).toBe(1);
    expect(body.summary.best.gross).toBe(72);
    expect(body.summary.birdies).toBe(1); // a pendente (18 birdies) ficou fora
  });

  test("distribuição de resultados por buraco", () => {
    expect(body.distribution.total_holes).toBe(39);
    expect(body.distribution.counts).toEqual({ eagle_plus: 0, birdie: 1, par: 36, bogey: 1, double_plus: 1 });
  });

  test("ida x volta e treino x torneio", () => {
    expect(body.front_back.front.per_nine).toBe(0);
    expect(body.front_back.back.per_nine).toBe(1);
    expect(body.by_kind.training).toEqual({ rounds: 2, avg_to_par: 1, avg_gross: 73 });
    expect(body.by_kind.tournament.rounds).toBe(0);
  });

  test("evolução lista as rodadas completas em ordem cronológica", () => {
    expect(body.trend.rounds.map((r) => r.gross)).toEqual([72, 74]);
    expect(body.trend.delta_last5).toBeNull(); // menos de 10 rodadas
  });

  test("outro clube não vê as rodadas deste", async () => {
    const res = await api(HOSTS.clubB, IDS.playerA).get("/api/players/me/performance?period=all");
    expect(res.body.rounds_analyzed).toBe(0);
    expect(res.body.summary.rounds).toBe(0);
  });
});

describe("histórico de partidas", () => {
  test("mostra treinos confirmados e torneios concluídos, só do próprio jogador", async () => {
    await db.query("UPDATE tournaments SET status = 'concluido' WHERE id = ?", [IDS.tournamentA]);
    await db.query("INSERT INTO inscriptions (tournament_id, user_id, status) VALUES (?, ?, 'APPROVED')", [IDS.tournamentA, IDS.playerA]);
    await db.query(
      "INSERT INTO scores (tournament_id, user_id, entity_ref, hole_number, round_number, strokes) VALUES (?, ?, ?, 1, 1, 3), (?, ?, ?, 2, 1, 4)",
      [IDS.tournamentA, IDS.playerA, IDS.playerA, IDS.tournamentA, IDS.playerA, IDS.playerA],
    );

    const res = await api(HOSTS.clubA, IDS.playerA).get(`/api/training/history/${IDS.playerA}`);
    expect(res.status).toBe(200);
    expect(res.body.trainings).toHaveLength(3); // trainingA + R1 + R2 (a pendente fica fora)
    expect(res.body.tournaments).toHaveLength(1);
    expect(Number(res.body.tournaments[0].total_strokes)).toBe(7);
    expect(Number(res.body.tournaments[0].score_to_par)).toBe(-1);

    const alheio = await api(HOSTS.clubA, IDS.playerB).get(`/api/training/history/${IDS.playerA}`);
    expect(alheio.status).toBe(403);
  });
});
