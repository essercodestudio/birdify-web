// Preenche um banco LOCAL recém-criado (vazio) com dados FALSOS para desenvolvimento.
// Chamado por scripts/local/novo-banco.sh; não rodar direto em banco com dados.
// Travas: DB_HOST local, NODE_ENV != production e DB_NAME terminando em _dev.
//
// Cenário:
//   - Clube 1 "Birdify" (é o que abre em http://localhost:3000) e Clube 2 "Clube Dois"
//   - Logins (senha teste123): admin@teste.local (admin dos 2 clubes), super@teste.local (Super Admin),
//     jogador1..8@teste.local
//   - Clube 1: campo de 18 buracos com 4 tees e regras de tee por handicap,
//     torneio ABERTO (daqui 7 dias, 4 inscritos, 1 grupo), torneio CONCLUÍDO
//     (há 14 dias, 4 jogadores com 18 buracos), treino finalizado, circuito e
//     patrocinador
//   - Clube 2: campo próprio + 1 torneio aberto (para conferir isolamento)
require("dotenv").config({ path: require("path").join(__dirname, "..", ".env"), quiet: true });
const mysql = require("mysql2/promise");
const bcrypt = require("bcryptjs");

const SENHA = "teste123";

// par e jardas (branco) dos 18 buracos; os outros tees são derivados
const PARES = [4, 4, 3, 5, 4, 4, 3, 4, 5, 4, 3, 4, 5, 4, 4, 3, 5, 4];
const JARDAS = [380, 360, 165, 510, 395, 340, 180, 405, 520, 370, 150, 385, 495, 410, 350, 175, 530, 400];

const TEES = [
  { name: "Azul", hex: "#2186c4", slot: "blue", fator: 1.06, hcp: [0, 7.9] },
  { name: "Branco", hex: "#ffffff", slot: "white", fator: 1.0, hcp: [8, 15.9] },
  { name: "Amarelo", hex: "#eab308", slot: "yellow", fator: 0.93, hcp: [16, 23.9] },
  { name: "Vermelho", hex: "#e41607", slot: "red", fator: 0.85, hcp: [24, 36] },
];

const ADMIN = { name: "Admin Teste", email: "admin@teste.local", gender: "M", role: "ADMIN" };
// Super Admin da plataforma (fase 3): sem vínculo em club_admins, entra em tudo.
const SUPER = { name: "Dono Birdify", email: "super@teste.local", gender: "M", role: "ADMIN" };
const JOGADORES = [
  ["Jogador Um", "M", 6.4],
  ["Jogadora Dois", "F", 18.2],
  ["Jogador Tres", "M", 12.0],
  ["Jogador Quatro", "M", 24.5],
  ["Jogadora Cinco", "F", 9.8],
  ["Jogador Seis", "M", 15.1],
  ["Jogador Sete", "M", 3.2],
  ["Jogadora Oito", "F", 28.0],
].map(([name, gender, hcp], i) => ({
  name, gender, hcp, role: "PLAYER", email: `jogador${i + 1}@teste.local`,
}));

// Score determinístico "realista": par + desvio conforme o handicap.
function tacadas(par, hcp, buraco, seed) {
  const r = ((buraco * 7 + seed * 13) % 10) / 10; // 0.0 .. 0.9
  const extraMedio = hcp / 18;
  let s = par + Math.round(extraMedio + (r - 0.5) * 1.6);
  if (s < par - 1) s = par - 1;
  if (s < 2) s = 2;
  return s;
}

(async () => {
  const host = (process.env.DB_HOST || "").trim();
  const dbName = process.env.DB_NAME || "";
  if (!["127.0.0.1", "localhost"].includes(host) || process.env.NODE_ENV === "production") {
    console.error(`Recusado: DB_HOST="${host}" não é local (ou NODE_ENV=production).`);
    process.exit(1);
  }
  if (!dbName.endsWith("_dev")) {
    console.error(`Recusado: DB_NAME="${dbName}" não termina em _dev.`);
    process.exit(1);
  }

  const c = await mysql.createConnection({
    host,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: dbName,
    timezone: "-03:00",
  });
  await c.query("SET time_zone = '-03:00'");

  const [[{ n }]] = await c.query("SELECT COUNT(*) AS n FROM users");
  if (n > 0) {
    console.error(`Recusado: '${dbName}' já tem usuários. Use scripts/local/novo-banco.sh para recriar do zero.`);
    process.exit(1);
  }

  await c.beginTransaction();
  try {
    // ---- Clubes ----
    await c.query(
      `INSERT INTO clubs (id, name, domain, primary_color, background_color) VALUES
         (1, 'Birdify', 'localhost', '#22c55e', '#0f172a'),
         (2, 'Clube Dois', 'clube2.localhost', '#3b82f6', '#0f172a')`
    );

    // ---- Usuários ----
    const hash = bcrypt.hashSync(SENHA, 10);
    const ids = {};
    for (const u of [ADMIN, SUPER, ...JOGADORES]) {
      const [r] = await c.execute(
        "INSERT INTO users (name, email, password_hash, gender, role) VALUES (?, ?, ?, ?, ?)",
        [u.name, u.email, hash, u.gender, u.role]
      );
      ids[u.email] = r.insertId;
    }
    const adminId = ids[ADMIN.email];
    await c.query("INSERT INTO club_admins (user_id, club_id) VALUES (?, 1), (?, 2)", [adminId, adminId]);
    await c.query("INSERT INTO platform_admins (user_id) VALUES (?)", [ids[SUPER.email]]);
    const jog = JOGADORES.map((j) => ({ ...j, id: ids[j.email] }));

    // ---- Campos ----
    async function criarCampo(clubId, nome, cidade, uf) {
      const [r] = await c.execute(
        "INSERT INTO courses (name, city, state, location, club_id) VALUES (?, ?, ?, ?, ?)",
        [nome, cidade, uf, `${cidade} - ${uf}`, clubId]
      );
      const courseId = r.insertId;
      const jardas = (i, slot) => Math.round(JARDAS[i] * TEES.find((t) => t.slot === slot).fator);
      const linhas = PARES.map((par, i) => [
        courseId, i + 1, par, jardas(i, "white"), jardas(i, "yellow"), jardas(i, "blue"), jardas(i, "red"),
      ]);
      await c.query(
        "INSERT INTO holes (course_id, hole_number, par, yards_white, yards_yellow, yards_blue, yards_red) VALUES ?",
        [linhas]
      );
      // tabela legada ainda lida por alguns relatórios
      await c.query(
        "INSERT INTO course_holes (course_id, hole_number, par, yards_white, yards_yellow, yards_blue, yards_red) VALUES ?",
        [linhas]
      );
      for (const [ordem, t] of TEES.entries()) {
        const [rt] = await c.execute(
          "INSERT INTO course_tees (course_id, tee_name, color_hex, display_order) VALUES (?, ?, ?, ?)",
          [courseId, t.name, t.hex, ordem]
        );
        await c.execute("INSERT INTO course_yard_slot_map (course_id, slot, tee_id) VALUES (?, ?, ?)", [
          courseId, t.slot, rt.insertId,
        ]);
        await c.execute(
          `INSERT INTO course_tee_rules (course_id, gender, tee_color, tee_id, handicap_min, handicap_max, display_order)
           VALUES (?, 'ALL', ?, ?, ?, ?, ?)`,
          [courseId, t.slot, rt.insertId, t.hcp[0], t.hcp[1], ordem]
        );
      }
      return courseId;
    }
    const campo1 = await criarCampo(1, "Campo Birdify", "Curitiba", "PR");
    const campo2 = await criarCampo(2, "Campo do Clube Dois", "São Paulo", "SP");

    // ---- Torneios ----
    async function criarTorneio(clubId, courseId, nome, diasOffset, status) {
      const [r] = await c.execute(
        `INSERT INTO tournaments
           (name, course_id, start_date, status, club_id, registration_deadline, description, fee, event_summary)
         VALUES (?, ?, DATE_ADD(CURDATE(), INTERVAL ? DAY) + INTERVAL 8 HOUR, ?, ?,
                 DATE_ADD(CURDATE(), INTERVAL ? DAY), ?, 'R$ 150,00', ?)`,
        [nome, courseId, diasOffset, status, clubId, diasOffset - 1,
          "Torneio de teste gerado pelo seed local.", "18 buracos, stroke play, saída shotgun."]
      );
      const tid = r.insertId;
      await c.execute(
        `INSERT INTO tournament_rounds (tournament_id, round_number, round_date, course_id)
         VALUES (?, 1, DATE_ADD(CURDATE(), INTERVAL ? DAY) + INTERVAL 8 HOUR, ?)`,
        [tid, diasOffset, courseId]
      );
      return tid;
    }
    async function grupo(tid, nome, codigo, jogadores) {
      const [g] = await c.execute(
        "INSERT INTO tournament_groups (tournament_id, round_number, group_name, access_code, starting_hole) VALUES (?, 1, ?, ?, 1)",
        [tid, nome, codigo]
      );
      for (const j of jogadores) {
        await c.execute(
          "INSERT INTO inscriptions (tournament_id, user_id, status) VALUES (?, ?, 'APPROVED')",
          [tid, j.id]
        );
        await c.execute(
          "INSERT INTO group_players (group_id, user_id, handicap, tee_color) VALUES (?, ?, ?, ?)",
          [g.insertId, j.id, j.hcp, TEES.find((t) => j.hcp >= t.hcp[0] && j.hcp <= t.hcp[1]).name]
        );
      }
      return g.insertId;
    }

    const aberto = await criarTorneio(1, campo1, "Torneio Aberto (teste)", 7, "OPEN");
    await grupo(aberto, "Grupo 1", "ABERTO1", jog.slice(0, 4));
    // inscrição pendente para testar aprovação no admin
    await c.execute("INSERT INTO inscriptions (tournament_id, user_id, status) VALUES (?, ?, 'PENDING')", [aberto, jog[4].id]);

    const concluido = await criarTorneio(1, campo1, "Torneio Concluído (teste)", -14, "concluido");
    await grupo(concluido, "Grupo 1", "CONCL01", jog.slice(0, 4));
    const scores = [];
    jog.slice(0, 4).forEach((j, k) => {
      PARES.forEach((par, i) => scores.push([concluido, j.id, j.id, i + 1, 1, tacadas(par, j.hcp, i + 1, k)]));
    });
    await c.query(
      "INSERT INTO scores (tournament_id, user_id, entity_ref, hole_number, round_number, strokes) VALUES ?",
      [scores]
    );

    const abertoC2 = await criarTorneio(2, campo2, "Torneio do Clube Dois (teste)", 10, "OPEN");
    await grupo(abertoC2, "Grupo 1", "CLUBE2A", jog.slice(5, 8));

    // ---- Circuito (o concluído é a etapa 1) ----
    const [circ] = await c.execute(
      "INSERT INTO circuits (name, description, total_stages, club_id) VALUES ('Circuito Teste', 'Circuito gerado pelo seed local.', 3, 1)"
    );
    await c.execute("INSERT INTO circuit_stages (circuit_id, tournament_id, stage_number) VALUES (?, ?, 1)", [
      circ.insertId, concluido,
    ]);
    await c.query("INSERT INTO circuit_point_rules (circuit_id, position, points) VALUES ?", [
      [[circ.insertId, 1, 100], [circ.insertId, 2, 80], [circ.insertId, 3, 60], [circ.insertId, 4, 50]],
    ]);
    const [sp] = await c.execute(
      "INSERT INTO sponsors (club_id, name, logo_url, link_url) VALUES (1, 'Patrocinador Teste', '/logo192.png', NULL)"
    );
    await c.execute("INSERT INTO circuit_sponsors (circuit_id, sponsor_id, display_order) VALUES (?, ?, 0)", [
      circ.insertId, sp.insertId,
    ]);

    // ---- Treino do dia (partida com amigos) finalizado ----
    const [tg] = await c.execute(
      `INSERT INTO training_groups (club_id, creator_id, course_id, group_name, access_code, starting_hole, status, created_at)
       VALUES (1, ?, ?, 'Treino de teste', 'TREINO1', 1, 'finalizado', NOW() - INTERVAL 3 DAY)`,
      [jog[0].id, campo1]
    );
    const tscores = [];
    for (const [k, j] of jog.slice(0, 3).entries()) {
      await c.execute("INSERT INTO training_participants (group_id, user_id, handicap) VALUES (?, ?, ?)", [
        tg.insertId, j.id, j.hcp,
      ]);
      PARES.forEach((par, i) => tscores.push([tg.insertId, j.id, i + 1, tacadas(par, j.hcp, i + 1, k + 5)]));
    }
    await c.query("INSERT INTO training_scores (group_id, user_id, hole_number, strokes) VALUES ?", [tscores]);

    // Clube de cadastro dos jogadores de teste = clube onde jogaram primeiro
    // (mesma regra do backfill da migration 2026_12_08_users_signup_club).
    await c.query(`
      UPDATE users u JOIN (
        SELECT user_id, club_id FROM (
          SELECT a.user_id, a.club_id, ROW_NUMBER() OVER (PARTITION BY a.user_id ORDER BY a.at, a.club_id) rn
            FROM (SELECT tp.user_id, tg.club_id, tp.joined_at at FROM training_participants tp JOIN training_groups tg ON tg.id = tp.group_id
                  UNION ALL
                  SELECT i.user_id, t.club_id, i.created_at FROM inscriptions i JOIN tournaments t ON t.id = i.tournament_id) a
        ) r WHERE rn = 1
      ) f ON f.user_id = u.id
      SET u.signup_club_id = f.club_id, u.signup_club_source = 'cadastro'
      WHERE u.role = 'PLAYER'`);

    await c.commit();
  } catch (e) {
    await c.rollback();
    throw e;
  }

  await c.end();
  console.log(`OK (LOCAL, ${dbName}): 2 clubes, 9 usuários, 2 campos, 3 torneios, 1 treino, 1 circuito.`);
  console.log(`Logins: ${ADMIN.email} (admin), ${SUPER.email} (Super Admin) e jogador1..8@teste.local, senha "${SENHA}".`);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
