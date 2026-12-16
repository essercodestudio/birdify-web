// Sala do treino só para quem participa (2026-12-15): antes qualquer jogador
// do clube abria /training/group/:id pela URL e via o código de acesso.
const db = require("../../db");
const { api, setRole } = require("../helpers/http");
const { IDS, HOSTS, resetDb } = require("../helpers/fixtures");

const OUTRO = 60;

beforeEach(async () => {
  await resetDb();
  await db.query(
    "INSERT INTO users (id, name, email, password_hash, role, gender) VALUES (?, 'Outro', 'outro@teste.com', 'x', 'PLAYER', 'M')",
    [OUTRO],
  );
  setRole(OUTRO, "PLAYER");
});

test("participante vê a sala e as tacadas", async () => {
  const g = await api(HOSTS.clubA, IDS.playerA).get(`/api/training/group/${IDS.trainingA}`).expect(200);
  expect(g.body.access_code).toBe("AAA");
  await api(HOSTS.clubA, IDS.playerA).get(`/api/training/scores/${IDS.trainingA}`).expect(200);
});

test("quem não participa não vê sala, código nem tacadas", async () => {
  const g = await api(HOSTS.clubA, OUTRO).get(`/api/training/group/${IDS.trainingA}`);
  expect(g.status).toBe(403);
  expect(g.body.access_code).toBeUndefined();
  await api(HOSTS.clubA, OUTRO).get(`/api/training/scores/${IDS.trainingA}`).expect(403);
});

test("quem recusou o treino também não vê", async () => {
  await db.query(
    "INSERT INTO training_participants (group_id, user_id, confirmation_status) VALUES (?, ?, 'recusado')",
    [IDS.trainingA, OUTRO],
  );
  await api(HOSTS.clubA, OUTRO).get(`/api/training/group/${IDS.trainingA}`).expect(403);
});
