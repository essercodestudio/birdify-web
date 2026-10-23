// Cenário fixo com DOIS clubes isolados (A e B) + o clube 1 (fallback).
// IDs explícitos pra os testes referenciarem sem consultar o banco.
//
// resetDb() zera TODAS as tabelas do banco de teste e recria o cenário —
// chamar em beforeAll (ou beforeEach em testes que escrevem).
const db = require("../../db");

const IDS = {
  clubFallback: 1,
  clubA: 2,
  clubB: 3,
  adminA: 10,
  adminB: 11,
  playerA: 20,
  playerB: 21,
  playerB2: 22,
  courseA: 100,
  courseB: 101,
  tournamentA: 300,
  tournamentB: 301,
  trainingA: 500,
  trainingB: 501,
  circuitA: 600,
  circuitB: 601,
  sponsorA: 700,
  sponsorB: 701,
};

const HOSTS = {
  clubA: "clube-a.test",
  clubB: "clube-b.test",
  unknown: "desconhecido.test",
};

// hole id = course_id * 100 + hole_number (ex.: curso 101, buraco 1 → 10101)
const holeId = (courseId, holeNumber) => courseId * 100 + holeNumber;

async function truncateAll() {
  const [tables] = await db.query(
    "SELECT TABLE_NAME AS t FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE'"
  );
  const conn = await db.getConnection();
  try {
    await conn.query("SET FOREIGN_KEY_CHECKS = 0");
    for (const { t } of tables) await conn.query(`TRUNCATE TABLE \`${t}\``);
    await conn.query("SET FOREIGN_KEY_CHECKS = 1");
  } finally {
    conn.release();
  }
}

async function seed() {
  const { clubFallback, clubA, clubB } = IDS;
  await db.query(
    `INSERT INTO clubs (id, name, domain, primary_color) VALUES
       (?, 'Birdify', 'birdify.test', '#22c55e'),
       (?, 'Clube A', ?, '#111111'),
       (?, 'Clube B', ?, '#222222')`,
    [clubFallback, clubA, HOSTS.clubA, clubB, HOSTS.clubB]
  );

  // Senha não importa: os testes geram JWT direto.
  await db.query(
    `INSERT INTO users (id, name, email, password_hash, role, gender) VALUES
       (?, 'Admin A',   'admin-a@test',   'x', 'ADMIN',  'M'),
       (?, 'Admin B',   'admin-b@test',   'x', 'ADMIN',  'M'),
       (?, 'Jogador A', 'player-a@test',  'x', 'PLAYER', 'M'),
       (?, 'Jogador B', 'player-b@test',  'x', 'PLAYER', 'F'),
       (?, 'Jogador B2','player-b2@test', 'x', 'PLAYER', 'M')`,
    [IDS.adminA, IDS.adminB, IDS.playerA, IDS.playerB, IDS.playerB2]
  );
  await db.query("INSERT INTO club_admins (user_id, club_id) VALUES (?, ?), (?, ?)", [
    IDS.adminA, clubA, IDS.adminB, clubB,
  ]);

  await db.query(
    `INSERT INTO courses (id, name, city, state, club_id) VALUES
       (?, 'Campo A', 'Cidade A', 'SP', ?),
       (?, 'Campo B', 'Cidade B', 'PR', ?)`,
    [IDS.courseA, clubA, IDS.courseB, clubB]
  );
  const holes = [];
  for (const courseId of [IDS.courseA, IDS.courseB]) {
    for (let n = 1; n <= 18; n++) holes.push([holeId(courseId, n), courseId, n, 4, 350]);
  }
  await db.query(
    "INSERT INTO holes (id, course_id, hole_number, par, yards_white) VALUES ?",
    [holes]
  );

  await db.query(
    `INSERT INTO tournaments (id, name, course_id, start_date, status, club_id) VALUES
       (?, 'Torneio A', ?, NOW(), 'OPEN', ?),
       (?, 'Torneio B', ?, NOW(), 'OPEN', ?)`,
    [IDS.tournamentA, IDS.courseA, clubA, IDS.tournamentB, IDS.courseB, clubB]
  );

  await db.query(
    `INSERT INTO training_groups (id, club_id, creator_id, course_id, group_name, access_code, starting_hole, status) VALUES
       (?, ?, ?, ?, 'Treino A', 'AAA', 1, 'finalizado'),
       (?, ?, ?, ?, 'Treino B', 'BBB', 1, 'finalizado')`,
    [IDS.trainingA, clubA, IDS.playerA, IDS.courseA, IDS.trainingB, clubB, IDS.playerB, IDS.courseB]
  );
  await db.query(
    "INSERT INTO training_participants (group_id, user_id, handicap) VALUES (?, ?, 10), (?, ?, 12), (?, ?, 20)",
    [IDS.trainingA, IDS.playerA, IDS.trainingB, IDS.playerB, IDS.trainingB, IDS.playerB2]
  );
  const scores = [];
  for (let n = 1; n <= 3; n++) {
    scores.push([IDS.trainingA, IDS.playerA, n, 4]);
    scores.push([IDS.trainingB, IDS.playerB, n, 5]);
    scores.push([IDS.trainingB, IDS.playerB2, n, 6]);
  }
  await db.query(
    "INSERT INTO training_scores (group_id, user_id, hole_number, strokes) VALUES ?",
    [scores]
  );

  await db.query(
    "INSERT INTO circuits (id, name, club_id) VALUES (?, 'Circuito A', ?), (?, 'Circuito B', ?)",
    [IDS.circuitA, clubA, IDS.circuitB, clubB]
  );
  await db.query(
    "INSERT INTO sponsors (id, club_id, name, logo_url) VALUES (?, ?, 'Patrocinador A', '/a.png'), (?, ?, 'Patrocinador B', '/b.png')",
    [IDS.sponsorA, clubA, IDS.sponsorB, clubB]
  );
  await db.query(
    "INSERT INTO circuit_sponsors (circuit_id, sponsor_id, display_order) VALUES (?, ?, 0), (?, ?, 0)",
    [IDS.circuitA, IDS.sponsorA, IDS.circuitB, IDS.sponsorB]
  );
}

async function resetDb() {
  await truncateAll();
  await seed();
}

module.exports = { IDS, HOSTS, holeId, resetDb };
