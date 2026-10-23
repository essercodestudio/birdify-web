// Verificação CONTRA PRODUÇÃO: Achado CRÍTICO #1 da auditoria de segurança
// (2026-09-17) — confirma se o "Detetive de Domínios" (backend/server.js)
// ainda aceita Origin forjado pra resolver req.club, ou se o fix
// (commit a9792eb — gate por NODE_ENV !== "production") já está no ar.
//
// Diferente de scripts/verify/verify-origin-tenant-forge-unit.js (roda
// local, com db.js mockado, sem tocar produção), este aqui bate DE
// VERDADE nos domínios reais dos dois clubes, com um usuário jogador
// descartável criado via API.
//
// Cenário do exploit: jogador com JWT válido de QUALQUER clube forja o
// header Origin com o domínio de outro clube e passa a ver dado desse
// outro clube em rotas requireAuth não-admin.
//
// Como funciona:
//   1. Registra 1 usuário PLAYER novo via POST /api/auth/register no
//      domínio do Clube A (nome/email óbvios de teste, não usa conta real).
//   2. Login normal (Origin = domínio real do Clube A) → JWT.
//   3. Pra cada uma das 3 rotas requireAuth abaixo (sem side-effects,
//      confirmado por leitura do controller — só SELECT, nenhum INSERT/
//      UPDATE/DELETE):
//        - GET /api/tournaments/list
//        - GET /api/training/lobbies
//        - GET /api/courses/list
//      (as 3 são club-scoped via WHERE club_id = ? e não dependem do
//      histórico do usuário de teste — ao contrário de rotas como
//      /api/training/current, que precisam de user_id e, pra um usuário
//      recém-criado sem grupo em nenhum clube, sempre voltam null nos
//      dois lados — um "falso PASS" que não prova nada. Trocado por
//      /api/courses/list depois de checar o controller.)
//      faz 2 requisições pra MESMA URL (sempre o domínio do Clube A —
//      não muda o host real, só o header):
//        (a) Origin real (Clube A)      → baseline
//        (b) Origin forjado (Clube B)   → tentativa de exploit
//      PASS = respostas (a) e (b) idênticas (Origin foi ignorado).
//      FAIL = respostas diferentes (Origin ainda é honrado → vazamento).
//
// Cleanup: NÃO é automático (de propósito). Rodar DELETE em produção
// exigiria guardar credencial do MySQL de prod neste script local — o
// que contraria tanto o "portão humano" (Claude nunca roda comando de
// escrita direto em prod) quanto o TODO paralelo de rotação dessa mesma
// credencial. O script imprime o comando SQL exato no final pra rodar
// via SSH, mesmo padrão usado no resto desta auditoria.
//
// Como rodar:
//   cd scripts/verify
//   VERIFY_DOMAIN_A=paranagolf.birdify.com.br \
//   VERIFY_DOMAIN_B=pinehill.birdify.com.br \
//   node verify-origin-spoofing.js
//
// Sai 0 se as 3 rotas passarem (Origin ignorado), 1 se qualquer uma vazar.

const DOMAIN_A = process.env.VERIFY_DOMAIN_A || 'paranagolf.birdify.com.br';
const DOMAIN_B = process.env.VERIFY_DOMAIN_B || 'pinehill.birdify.com.br';
const BASE_A = `https://${DOMAIN_A}`;
const ORIGIN_A = `https://${DOMAIN_A}`;
const ORIGIN_B = `https://${DOMAIN_B}`;

// Sufixo único evita "e-mail já em uso" se o cleanup manual ainda não
// rodou de uma execução anterior.
const RUN_ID = Date.now();
const TEST_EMAIL = `verify-origin-test+${RUN_ID}@birdify.internal`;
const TEST_PASSWORD = 'VerifyOriginTest!2026';
const TEST_NAME = 'VERIFY ORIGIN SPOOFING TEST — pode deletar';

const ROUTES = [
  { name: 'GET /api/tournaments/list', path: '/api/tournaments/list' },
  { name: 'GET /api/training/lobbies', path: '/api/training/lobbies' },
  { name: 'GET /api/courses/list', path: '/api/courses/list' },
];

async function register() {
  const res = await fetch(`${BASE_A}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN_A },
    body: JSON.stringify({ name: TEST_NAME, email: TEST_EMAIL, password: TEST_PASSWORD, gender: 'M' }),
  });
  const j = await res.json();
  if (!res.ok) throw new Error(`Register falhou: ${res.status} ${JSON.stringify(j)}`);
  return j.userId;
}

async function login() {
  const res = await fetch(`${BASE_A}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN_A },
    body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD }),
  });
  const j = await res.json();
  if (!res.ok) throw new Error(`Login falhou: ${res.status} ${JSON.stringify(j)}`);
  return j.token;
}

async function getWithOrigin(path, token, origin) {
  const res = await fetch(`${BASE_A}${path}`, {
    headers: { Authorization: `Bearer ${token}`, Origin: origin },
  });
  const text = await res.text();
  let body;
  try { body = JSON.parse(text); } catch { body = text; }
  return { status: res.status, body };
}

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log(`${ok ? '✅' : '❌'} ${name}${detail ? ' — ' + detail : ''}`);
}

async function main() {
  console.log(`Clube A (real, host da requisição): ${DOMAIN_A}`);
  console.log(`Clube B (forjado via Origin):        ${DOMAIN_B}`);
  console.log(`Usuário de teste: ${TEST_EMAIL}\n`);

  const userId = await register();
  console.log(`Usuário de teste criado: id=${userId}\n`);

  const token = await login();

  for (const route of ROUTES) {
    const baseline = await getWithOrigin(route.path, token, ORIGIN_A);
    const forged = await getWithOrigin(route.path, token, ORIGIN_B);

    const baselineStr = JSON.stringify(baseline.body);
    const forgedStr = JSON.stringify(forged.body);
    const identical = baseline.status === forged.status && baselineStr === forgedStr;

    check(
      `${route.name} — Origin forjado ignorado (respostas idênticas)`,
      identical,
      identical
        ? `status=${baseline.status} ambos`
        : `baseline(A)=${baseline.status} ${baselineStr.slice(0, 120)} | forjado(B)=${forged.status} ${forgedStr.slice(0, 120)}`,
    );
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} rotas OK.`);
  if (failed.length > 0) {
    console.log('\n⚠️  VAZAMENTO CONFIRMADO — Origin forjado ainda muda a resposta em pelo menos 1 rota.');
  } else {
    console.log('\n✅ Nenhuma das 3 rotas mudou de resposta com Origin forjado.');
  }

  console.log('\n--- CLEANUP MANUAL (rode via SSH, não é automático de propósito) ---');
  console.log(`mysql -u root -p golf_db -e "DELETE FROM users WHERE email = '${TEST_EMAIL}';"`);

  process.exit(failed.length > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('ERRO FATAL:', err);
  console.log('\n⚠️  Se o usuário de teste chegou a ser criado, rode o cleanup manual acima trocando o e-mail se necessário.');
  process.exit(1);
});
