// Roda antes de cada arquivo de teste, ANTES de qualquer require do app.
// dotenv não sobrescreve variável já definida, então o pool do db.js
// conecta no banco de teste.
const { TEST_DB, assertSafe } = require("./testDb");

assertSafe();
process.env.DB_NAME = TEST_DB;
process.env.JWT_SECRET = process.env.JWT_SECRET || "segredo-de-teste";
// Origens dos clubes de fixture, pra os testes que mandam header Origin
// não serem barrados pelo CORS.
process.env.FRONTEND_URLS = "http://clube-a.test,http://clube-b.test,http://localhost:3000";
