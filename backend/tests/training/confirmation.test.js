// Treino com confirmação (Onda 3, 2026-11-24).
// Mudança 2026-12-02: parceiro adicionado pelo marcador entra JÁ confirmado e o
// ranking do dia é um só (sem "ao vivo" x "oficial"). Os testes de resposta/
// recusa abaixo seguem cobrindo linhas legadas 'pendente'/'recusado'.
// Regras cobertas: adicionar parceiro só do próprio clube e antes de começar;
// só o próprio jogador responde, dentro de 48h; ranking oficial / desempenho
// contam só confirmados; recusado some de tudo; admin vê e resolve só alertas
// do próprio clube.
const db = require("../../db");
const { api } = require("../helpers/http");
const { IDS, HOSTS, holeId, resetDb } = require("../helpers/fixtures");

const P30 = 30; // jogador extra do clube A (criado nos testes)

async function makeClubAPlayer(id, name) {
  await db.query(
    "INSERT INTO users (id, name, email, password_hash, role, gender) VALUES (?, ?, ?, 'x', 'PLAYER', 'M')",
    [id, name, `p${id}@test`],
  );
  // Ter jogado um treino do clube A é o que faz dele "jogador do clube A".
  await db.query(
    "INSERT INTO training_participants (group_id, user_id) VALUES (?, ?)",
    [IDS.trainingA, id],
  );
}

let codeSeq = 0;
async function createGroup(status, creatorId) {
  codeSeq += 1;
  const [r] = await db.query(
    `INSERT INTO training_groups (club_id, creator_id, course_id, group_name, access_code, starting_hole, status)
     VALUES (?, ?, ?, 'Treino teste', ?, 1, ?)`,
    [IDS.clubA, creatorId, IDS.courseA, `Z${codeSeq}`, status],
  );
  return r.insertId;
}

async function fullScores(groupId, userId, strokes) {
  const rows = [];
  for (let h = 1; h <= 18; h++) rows.push([groupId, userId, h, strokes]);
  await db.query("INSERT INTO training_scores (group_id, user_id, hole_number, strokes) VALUES ?", [rows]);
}

async function statusOf(groupId, userId) {
  const [[row]] = await db.query(
    "SELECT confirmation_status FROM training_participants WHERE group_id = ? AND user_id = ?",
    [groupId, userId],
  );
  return row?.confirmation_status;
}

describe("marcador adiciona parceiro", () => {
  let groupId;
  beforeEach(async () => {
    await resetDb();
    await makeClubAPlayer(P30, "Jogador Trinta");
    const res = await api(HOSTS.clubA, IDS.playerA).post("/api/training/create").send({ course_id: IDS.courseA });
    expect(res.status).toBe(200);
    groupId = res.body.groupId;
  });

  test("jogador de outro clube não pode ser adicionado", async () => {
    const res = await api(HOSTS.clubA, IDS.playerA).post("/api/training/add-player").send({ group_id: groupId, user_id: IDS.playerB });
    expect(res.status).toBe(404);
  });

  test("parceiro do clube entra já confirmado; repetir dá 409", async () => {
    const add = await api(HOSTS.clubA, IDS.playerA).post("/api/training/add-player").send({ group_id: groupId, user_id: P30 });
    expect(add.status).toBe(200);
    expect(await statusOf(groupId, P30)).toBe("confirmado");

    const det = await api(HOSTS.clubA, IDS.playerA).get(`/api/training/group/${groupId}`);
    expect(det.body.players.find((p) => p.id === P30).confirmation_status).toBe("confirmado");

    const again = await api(HOSTS.clubA, IDS.playerA).post("/api/training/add-player").send({ group_id: groupId, user_id: P30 });
    expect(again.status).toBe(409);
  });

  test("quem não está no grupo não adiciona ninguém", async () => {
    const res = await api(HOSTS.clubA, IDS.playerB).post("/api/training/add-player").send({ group_id: groupId, user_id: P30 });
    expect(res.status).toBe(403);
  });

  test("grupo de outro clube não é encontrado pelo domínio errado", async () => {
    const res = await api(HOSTS.clubB, IDS.playerA).post("/api/training/add-player").send({ group_id: groupId, user_id: P30 });
    expect(res.status).toBe(404);
  });

  test("depois de começar não dá para adicionar; antes dá para remover", async () => {
    await api(HOSTS.clubA, IDS.playerA).post("/api/training/add-player").send({ group_id: groupId, user_id: P30 });
    const rm = await api(HOSTS.clubA, IDS.playerA).post("/api/training/remove-player").send({ group_id: groupId, user_id: P30 });
    expect(rm.status).toBe(200);
    expect(await statusOf(groupId, P30)).toBeUndefined();

    await db.query("UPDATE training_groups SET status = 'ativo' WHERE id = ?", [groupId]);
    const add = await api(HOSTS.clubA, IDS.playerA).post("/api/training/add-player").send({ group_id: groupId, user_id: P30 });
    expect(add.status).toBe(403);
  });

  test("busca só devolve jogadores do clube do domínio", async () => {
    const res = await api(HOSTS.clubA, IDS.playerA).get("/api/training/players/search?q=Jogador");
    const ids = res.body.players.map((p) => p.id);
    expect(ids).toContain(P30);
    expect(ids).not.toContain(IDS.playerB);
    expect(ids).not.toContain(IDS.playerA); // ele mesmo não aparece
  });

  test("conta admin não usa as ações de jogador", async () => {
    const res = await api(HOSTS.clubA, IDS.adminA).post("/api/training/add-player").send({ group_id: groupId, user_id: P30 });
    expect(res.status).toBe(403);
  });
});

describe("parceiro confirma ou recusa", () => {
  let g;
  beforeEach(async () => {
    await resetDb();
    await makeClubAPlayer(P30, "Jogador Trinta");
    g = await createGroup("finalizado", IDS.playerA);
    await db.query("INSERT INTO training_participants (group_id, user_id) VALUES (?, ?)", [g, IDS.playerA]);
    await db.query(
      "INSERT INTO training_participants (group_id, user_id, confirmation_status, added_by) VALUES (?, ?, 'pendente', ?)",
      [g, P30, IDS.playerA],
    );
    await fullScores(g, IDS.playerA, 4);
    await fullScores(g, P30, 5);
  });

  test("a partida aparece pro parceiro, com o placar dele, só no domínio do clube", async () => {
    const res = await api(HOSTS.clubA, P30).get("/api/training/confirmations/pending");
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].total_strokes).toBe(90);
    expect(res.body[0].score_to_par).toBe(18);
    expect(res.body[0].holes).toHaveLength(18);
    expect(res.body[0].added_by_name).toBe("Jogador A");

    const outro = await api(HOSTS.clubB, P30).get("/api/training/confirmations/pending");
    expect(outro.body).toHaveLength(0);
  });

  test("ranking do dia é um só: o parceiro aparece (o antigo ?oficial=1 é ignorado)", async () => {
    const r1 = await api(HOSTS.clubA, IDS.playerA).get("/api/training/ranking/daily");
    expect(r1.body.ranking.find((r) => r.id === P30 && r.group_id === g)).toBeDefined();

    const r2 = await api(HOSTS.clubA, IDS.playerA).get("/api/training/ranking/daily?oficial=1");
    expect(r2.body.ranking.find((r) => r.id === P30 && r.group_id === g)).toBeDefined();
    expect(r2.body.hole_scores.find((s) => s.user_id === P30 && s.group_id === g)).toBeDefined();
  });

  test("confirmar passa a contar no ranking oficial e no desempenho", async () => {
    const antes = await api(HOSTS.clubA, P30).get("/api/players/me/performance?period=all");
    const r = await api(HOSTS.clubA, P30).post("/api/training/confirmations/respond").send({ group_id: g, decision: "confirmar" });
    expect(r.status).toBe(200);
    expect(await statusOf(g, P30)).toBe("confirmado");

    const depois = await api(HOSTS.clubA, P30).get("/api/players/me/performance?period=all");
    expect(depois.body.rounds_analyzed).toBe(antes.body.rounds_analyzed + 1);

    const oficial = await api(HOSTS.clubA, IDS.playerA).get("/api/training/ranking/daily?oficial=1");
    expect(oficial.body.ranking.find((x) => x.id === P30 && x.group_id === g)).toBeDefined();

    const denovo = await api(HOSTS.clubA, P30).post("/api/training/confirmations/respond").send({ group_id: g, decision: "recusar" });
    expect(denovo.status).toBe(409);
  });

  test("ninguém responde pelo outro", async () => {
    const r = await api(HOSTS.clubA, IDS.playerA).post("/api/training/confirmations/respond").send({ group_id: g, decision: "recusar" });
    expect(r.status).toBe(409); // playerA já é confirmado; P30 continua pendente
    expect(await statusOf(g, P30)).toBe("pendente");
  });

  test("recusar tira do ranking e gera alerta só pro admin do clube", async () => {
    await api(HOSTS.clubA, P30).post("/api/training/confirmations/respond").send({ group_id: g, decision: "recusar" });

    const vivo = await api(HOSTS.clubA, IDS.playerA).get("/api/training/ranking/daily");
    expect(vivo.body.ranking.find((x) => x.id === P30 && x.group_id === g)).toBeUndefined();

    const alertasA = await api(HOSTS.clubA, IDS.adminA).get("/api/admin/trainings/confirmations");
    expect(alertasA.status).toBe(200);
    expect(alertasA.body.find((a) => a.user_id === P30).motivo).toBe("recusou");

    const alertasB = await api(HOSTS.clubB, IDS.adminB).get("/api/admin/trainings/confirmations");
    expect(alertasB.body).toHaveLength(0);

    const resolveB = await api(HOSTS.clubB, IDS.adminB).post("/api/admin/trainings/confirmations/resolve").send({ group_id: g, user_id: P30, action: "validar" });
    expect(resolveB.status).toBe(404);

    const resolveA = await api(HOSTS.clubA, IDS.adminA).post("/api/admin/trainings/confirmations/resolve").send({ group_id: g, user_id: P30, action: "remover" });
    expect(resolveA.status).toBe(200);
    const depois = await api(HOSTS.clubA, IDS.adminA).get("/api/admin/trainings/confirmations");
    expect(depois.body).toHaveLength(0);

    const hist = await api(HOSTS.clubA, IDS.adminA).get("/api/admin/trainings/confirmations/history");
    expect(hist.body).toHaveLength(1);
    expect(hist.body[0]).toMatchObject({ user_id: P30, motivo: "recusou", decisao: "removeu", admin_name: "Admin A" });
    const histB = await api(HOSTS.clubB, IDS.adminB).get("/api/admin/trainings/confirmations/history");
    expect(histB.body).toHaveLength(0);
  });

  test("prazo de 48h vencido: jogador não responde mais, admin valida", async () => {
    await db.query("UPDATE training_groups SET created_at = NOW() - INTERVAL 3 DAY WHERE id = ?", [g]);

    const r = await api(HOSTS.clubA, P30).post("/api/training/confirmations/respond").send({ group_id: g, decision: "confirmar" });
    expect(r.status).toBe(409);
    const pend = await api(HOSTS.clubA, P30).get("/api/training/confirmations/pending");
    expect(pend.body).toHaveLength(0);

    const alertas = await api(HOSTS.clubA, IDS.adminA).get("/api/admin/trainings/confirmations");
    expect(alertas.body.find((a) => a.user_id === P30).motivo).toBe("prazo_vencido");

    const ok = await api(HOSTS.clubA, IDS.adminA).post("/api/admin/trainings/confirmations/resolve").send({ group_id: g, user_id: P30, action: "validar" });
    expect(ok.status).toBe(200);
    expect(await statusOf(g, P30)).toBe("confirmado");
  });

  test("finalizar não exige buracos de quem recusou", async () => {
    const g2 = await createGroup("ativo", IDS.playerA);
    await db.query("INSERT INTO training_participants (group_id, user_id) VALUES (?, ?)", [g2, IDS.playerA]);
    await db.query(
      "INSERT INTO training_participants (group_id, user_id, confirmation_status) VALUES (?, ?, 'recusado')",
      [g2, P30],
    );
    await fullScores(g2, IDS.playerA, 4);
    const res = await api(HOSTS.clubA, IDS.playerA).post("/api/training/finish").send({ group_id: g2 });
    expect(res.status).toBe(200);
    expect(holeId(IDS.courseA, 1)).toBeGreaterThan(0); // fixture de buracos intacta
  });
});

describe("painel do admin mostra as pendências", () => {
  test("conta alertas de treino e inscrições pendentes só do próprio clube", async () => {
    await resetDb();
    await makeClubAPlayer(P30, "Jogador Trinta");
    const g = await createGroup("finalizado", IDS.playerA);
    await db.query(
      "INSERT INTO training_participants (group_id, user_id, confirmation_status, responded_at) VALUES (?, ?, 'recusado', NOW())",
      [g, P30],
    );
    await db.query("INSERT INTO inscriptions (tournament_id, user_id, status) VALUES (?, ?, 'PENDING')", [IDS.tournamentA, P30]);

    const a = await api(HOSTS.clubA, IDS.adminA).get("/api/admin/dashboard");
    expect(a.status).toBe(200);
    expect(a.body.pendencias).toEqual({ inscricoes_pendentes: 1, treino_alertas: 1 });

    const b = await api(HOSTS.clubB, IDS.adminB).get("/api/admin/dashboard");
    expect(b.body.pendencias).toEqual({ inscricoes_pendentes: 0, treino_alertas: 0 });
  });
});
