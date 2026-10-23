// Verificação de UNIDADE (sem banco): Achado CRÍTICO #1 da auditoria de
// segurança (2026-09-17) — o "Detetive de Domínios" (backend/server.js)
// não pode mais confiar no header Origin pra resolver req.club em produção.
//
// Por que esse script existe (em vez de só o verify-origin-tenant-forge.js
// que precisa de MySQL): esta máquina não tem MySQL/Docker/Homebrew
// instalados, então não dá pra rodar um teste ponta-a-ponta com banco real
// localmente agora. Em vez de pular a validação local (o que o protocolo
// de segurança combinado proíbe — "testado LOCALMENTE sempre que
// possível, antes de propor pra produção"), este script isola exatamente
// a decisão que importa: qual valor de `domain` chega até a query
// `SELECT * FROM clubs WHERE domain = ?` (backend/server.js:154).
//
// Como: injeta um mock de backend/db.js no cache de módulos do Node ANTES
// de exigir (require) o backend/server.js real — ou seja, o middleware
// "Detetive de Domínios" que roda aqui é o CÓDIGO REAL do arquivo, não uma
// reimplementação. O mock só grava qual `domain` foi passado pra query e
// devolve "nenhum clube encontrado" (cai no fallback, o que não importa
// pra esse teste — só nos importa o argumento da query).
//
// A requisição é feita pra uma rota que não existe
// (`/__verify_nonexistent__`), então o middleware roda (ele é registrado
// via app.use ANTES das rotas, roda pra qualquer path) mas nenhum
// controller/rota real é acionado depois — só o Detetive de Domínios e,
// em seguida, o 404 padrão do Express. Isso evita precisar mockar as
// dezenas de outras queries que os controllers fariam.
//
// NODE_ENV é lido em tempo de REQUEST pelo middleware (process.env.NODE_ENV
// direto, sem cache no require), então dá pra alternar entre os cenários
// "produção" e "dev" na mesma instância do servidor, sem precisar
// derrubar/subir de novo.
//
// Cenários testados (Host real da conexão é sempre "localhost", porque é
// uma conexão direta a 127.0.0.1 nesta máquina — não dá pra forjar isso,
// é exatamente o ponto: só o Origin é forjável):
//   U1  NODE_ENV=test,       sem Origin        → domain = "localhost" (host real)
//   U2  NODE_ENV=test,       Origin forjado    → domain = domínio forjado (comportamento
//                                                 de dev/teste preservado de propósito,
//                                                 é o que scripts/verify/*multitenant.js usam)
//   U3  NODE_ENV=production, sem Origin        → domain = "localhost" (host real)
//   U4  NODE_ENV=production, Origin forjado    → domain = "localhost" (Origin IGNORADO — fix)
//
// Como rodar:  cd scripts/verify && node verify-origin-tenant-forge-unit.js
// Sai 0 se os 4 cenários baterem, 1 se qualquer um falhar.

const path = require('path');
const Module = require('module');

const DB_PATH = path.join(__dirname, '..', '..', 'backend', 'db.js');
const dbResolved = require.resolve(DB_PATH);

const recordedDomains = [];
const dbMock = {
  query: async (sql, params) => {
    if (/FROM clubs WHERE domain/.test(sql)) {
      recordedDomains.push(params[0]);
    }
    return [[]]; // nenhum clube encontrado -> cai no fallback, irrelevante aqui
  },
};

// Injeta o mock no cache ANTES de qualquer require de backend/db.js
require.cache[dbResolved] = {
  id: dbResolved,
  filename: dbResolved,
  loaded: true,
  exports: dbMock,
};

// Evita side effects de infra que não interessam a este teste:
// server.js cria diretórios de upload e sobe cron/socket.io reais, o que é
// inofensivo, mas fixamos uma porta livre alta pra não colidir com nada.
process.env.PORT = process.env.VERIFY_UNIT_PORT || '34599';
process.env.NODE_ENV = 'test'; // valor inicial; alternado por cenário abaixo
// O domínio forjado precisa estar na allow-list do CORS pra passar pela
// verificação em server.js:48-53 ANTES de chegar no Detetive de Domínios
// — exatamente como aconteceria de verdade: pra um atacante explorar
// isso, o Origin forjado tem que ser de um clube JÁ cadastrado e
// liberado (o que é sempre o caso pra qualquer outro clube real do
// sistema, já que o CORS dele precisa estar liberado pro próprio
// frontend funcionar). Confirmado na prática: a 1ª tentativa deste
// script sem isso levou um 403 do CORS antes mesmo do Detetive rodar.
process.env.FRONTEND_URLS = 'http://localhost:3000,http://clube-forjado.exemplo.com';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'verify-unit-test-secret';

const results = [];
function check(name, condition, detail) {
  results.push({ name, ok: !!condition, detail });
  console.log(`${condition ? '✅' : '❌'} ${name}${detail ? ' — ' + detail : ''}`);
}

async function hit(origin) {
  recordedDomains.length = 0;
  await fetch(`http://localhost:${process.env.PORT}/__verify_nonexistent__`, {
    headers: origin ? { Origin: origin } : {},
  });
  return recordedDomains[0]; // domain que chegou até a query
}

async function main() {
  // Requer o server.js REAL só depois do mock estar no cache.
  require(path.join(__dirname, '..', '..', 'backend', 'server.js'));
  // Pequena espera pro app.listen() completar o bind da porta.
  await new Promise((r) => setTimeout(r, 300));

  process.env.NODE_ENV = 'test';
  const u1 = await hit(null);
  check('U1 (dev, sem Origin) → domain = host real (localhost)', u1 === 'localhost', `got "${u1}"`);

  const u2 = await hit('http://clube-forjado.exemplo.com');
  check('U2 (dev, Origin forjado) → domain = Origin (preserva scripts de teste)', u2 === 'clube-forjado.exemplo.com', `got "${u2}"`);

  process.env.NODE_ENV = 'production';
  const u3 = await hit(null);
  check('U3 (prod, sem Origin) → domain = host real (localhost)', u3 === 'localhost', `got "${u3}"`);

  const u4 = await hit('http://clube-forjado.exemplo.com');
  check('U4 (prod, Origin forjado) → domain = host real (localhost), Origin IGNORADO', u4 === 'localhost', `got "${u4}"`);

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passaram.`);
  process.exit(failed.length > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('ERRO FATAL:', err);
  process.exit(1);
});
