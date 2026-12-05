// Vazamentos e bugs encontrados na Etapa 0 (2026-10-23), escritos com o
// comportamento CORRETO esperado. Eram `test.failing` até a correção na
// Onda 0 (2026-11-30); agora são testes normais e protegem contra regressão.
const db = require("../../db");
const { api } = require("../helpers/http");
const { IDS, HOSTS, holeId, resetDb } = require("../helpers/fixtures");

beforeEach(resetDb);

const YARDS = { yards_white: 350, yards_yellow: null, yards_blue: null, yards_red: null };

describe("treino do dia — leitura entre clubes", () => {
  test("jogador de A não lê scores de treino de B", async () => {
    const res = await api(HOSTS.clubA, IDS.playerA).get(`/api/training/scores/${IDS.trainingB}`);
    expect([403, 404]).toContain(res.status);
  });

  test("jogador de A não lê scorecard de jogador em treino de B", async () => {
    const res = await api(HOSTS.clubA, IDS.playerA).get(
      `/api/training/scorecard/${IDS.trainingB}/${IDS.playerB}`
    );
    expect([403, 404]).toContain(res.status);
  });
});

describe("admin — escrita entre clubes", () => {
  test("admin A não altera buracos do campo de B via update-holes", async () => {
    await api(HOSTS.clubA, IDS.adminA)
      .post("/api/courses/update-holes")
      .send({
        holes: [
          // 1º buraco é de A (passa na checagem atual); 2º é de B.
          { id: holeId(IDS.courseA, 1), ...YARDS, par: 4 },
          { id: holeId(IDS.courseB, 1), ...YARDS, par: 5, yards_white: 999 },
        ],
      });
    const [[hole]] = await db.query("SELECT par, yards_white FROM holes WHERE id = ?", [
      holeId(IDS.courseB, 1),
    ]);
    expect(hole).toEqual({ par: 4, yards_white: 350 });
  });

  test("admin A não desvincula patrocinador de circuito de B", async () => {
    await api(HOSTS.clubA, IDS.adminA).delete(
      `/api/circuits/${IDS.circuitB}/sponsors/${IDS.sponsorB}`
    );
    const [rows] = await db.query(
      "SELECT 1 FROM circuit_sponsors WHERE circuit_id = ? AND sponsor_id = ?",
      [IDS.circuitB, IDS.sponsorB]
    );
    expect(rows).toHaveLength(1);
  });
});

describe("bugs funcionais conhecidos", () => {
  test("admin reabre torneio concluído (front manda 'OPEN')", async () => {
    await db.query("UPDATE tournaments SET status = 'concluido' WHERE id = ?", [IDS.tournamentA]);
    const res = await api(HOSTS.clubA, IDS.adminA)
      .put(`/api/tournaments/status/${IDS.tournamentA}`)
      .send({ status: "OPEN" });
    expect(res.status).toBe(200);
    const [[t]] = await db.query("SELECT status FROM tournaments WHERE id = ?", [IDS.tournamentA]);
    expect(t.status).toBe("OPEN");
  });
});
