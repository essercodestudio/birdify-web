// Treino rápido (2026-12-15): o marcador pode finalizar sem completar o
// percurso, depois de confirmar na tela (allow_incomplete). Sem a confirmação
// o servidor continua recusando (Bug B, 2026-08-13).
const db = require("../../db");
const { api } = require("../helpers/http");
const { IDS, HOSTS, resetDb } = require("../helpers/fixtures");

const statusOf = async (id) => (await db.query("SELECT status FROM training_groups WHERE id = ?", [id]))[0][0].status;

beforeEach(async () => {
  await resetDb();
  // Treino A da fixture: 3 buracos marcados. Volta para "em andamento".
  await db.query("UPDATE training_groups SET status = 'ativo' WHERE id IN (?, ?)", [IDS.trainingA, IDS.trainingB]);
});

test("sem confirmação, percurso incompleto continua recusado", async () => {
  const res = await api(HOSTS.clubA, IDS.playerA).post("/api/training/finish").send({ group_id: IDS.trainingA });
  expect(res.status).toBe(400);
  expect(res.body.code).toBe("TRAINING_INCOMPLETE");
  expect(await statusOf(IDS.trainingA)).toBe("ativo");
});

test("com confirmação, finaliza com os buracos jogados", async () => {
  const res = await api(HOSTS.clubA, IDS.playerA).post("/api/training/finish")
    .send({ group_id: IDS.trainingA, allow_incomplete: true });
  expect(res.status).toBe(200);
  expect(await statusOf(IDS.trainingA)).toBe("finalizado");
});

test("não finaliza treino sem nenhum buraco marcado", async () => {
  await db.query("DELETE FROM training_scores WHERE group_id = ?", [IDS.trainingA]);
  const res = await api(HOSTS.clubA, IDS.playerA).post("/api/training/finish")
    .send({ group_id: IDS.trainingA, allow_incomplete: true });
  expect(res.status).toBe(400);
  expect(await statusOf(IDS.trainingA)).toBe("ativo");
});

test("flag precisa ser booleano verdadeiro (texto não libera)", async () => {
  const res = await api(HOSTS.clubA, IDS.playerA).post("/api/training/finish")
    .send({ group_id: IDS.trainingA, allow_incomplete: "true" });
  expect(res.status).toBe(400);
});

test("isolamento: não finaliza treino de outro clube", async () => {
  const res = await api(HOSTS.clubA, IDS.playerB).post("/api/training/finish")
    .send({ group_id: IDS.trainingB, allow_incomplete: true });
  expect(res.status).toBe(403);
  expect(await statusOf(IDS.trainingB)).toBe("ativo");
});
