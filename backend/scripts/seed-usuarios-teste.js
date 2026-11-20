// Cria/atualiza usuários de teste com senha conhecida no banco LOCAL.
// Uso: cd backend && node scripts/seed-usuarios-teste.js
// Se recusa a rodar fora do banco local.
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');

const SENHA = 'teste123';
const USUARIOS = [
  { name: 'Admin Teste', email: 'admin@teste.local', gender: 'M', role: 'ADMIN' },
  { name: 'Jogador Um', email: 'jogador1@teste.local', gender: 'M', role: 'PLAYER' },
  { name: 'Jogadora Dois', email: 'jogador2@teste.local', gender: 'F', role: 'PLAYER' },
  { name: 'Jogador Tres', email: 'jogador3@teste.local', gender: 'M', role: 'PLAYER' },
];

(async () => {
  const host = (process.env.DB_HOST || '').trim();
  if (!['127.0.0.1', 'localhost'].includes(host) || process.env.NODE_ENV === 'production') {
    console.error(`Recusado: DB_HOST="${host}" não é local (ou NODE_ENV=production).`);
    process.exit(1);
  }

  const c = await mysql.createConnection({
    host,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
  });

  const hash = bcrypt.hashSync(SENHA, 10);
  const [clubs] = await c.query('SELECT id FROM clubs');

  for (const u of USUARIOS) {
    await c.execute(
      `INSERT INTO users (name, email, password_hash, gender, role) VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE name = VALUES(name), password_hash = VALUES(password_hash),
         gender = VALUES(gender), role = VALUES(role)`,
      [u.name, u.email, hash, u.gender, u.role]
    );
    if (u.role === 'ADMIN') {
      const [[row]] = await c.execute('SELECT id FROM users WHERE email = ?', [u.email]);
      for (const cl of clubs) {
        await c.execute('INSERT IGNORE INTO club_admins (user_id, club_id) VALUES (?, ?)', [row.id, cl.id]);
      }
    }
  }

  await c.end();
  console.log(`OK (LOCAL, ${process.env.DB_NAME}): ${USUARIOS.map((u) => u.email).join(', ')} — senha "${SENHA}"`);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
