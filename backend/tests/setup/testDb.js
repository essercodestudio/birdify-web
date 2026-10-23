// Configuração e travas do banco de teste. Usado pelo globalSetup (cria o
// banco) e pelo env.js (aponta o pool do app pra ele).
//
// Travas — o setup DROPA e recria o banco de teste, então recusa rodar se:
//   - o nome não terminar em "_test";
//   - o nome for igual ao banco de origem (DB_NAME do .env);
//   - o host não for local (protege contra .env apontando pra produção).
const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../../.env"), quiet: true });

const SOURCE_DB = process.env.DB_NAME;
const TEST_DB = process.env.TEST_DB_NAME || `${SOURCE_DB}_test`;
const HOST = process.env.DB_HOST || "localhost";

function assertSafe() {
  if (!/_test$/.test(TEST_DB)) {
    throw new Error(`Banco de teste precisa terminar em _test (recebido: ${TEST_DB}).`);
  }
  if (TEST_DB === SOURCE_DB) {
    throw new Error("Banco de teste não pode ser o mesmo do DB_NAME.");
  }
  if (!["localhost", "127.0.0.1", "::1"].includes(HOST)) {
    throw new Error(`Testes só rodam contra MySQL local (DB_HOST=${HOST}).`);
  }
}

module.exports = { SOURCE_DB, TEST_DB, HOST, assertSafe };
