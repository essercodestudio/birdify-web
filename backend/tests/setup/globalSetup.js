// Recria o banco de teste copiando a ESTRUTURA (sem dados) do banco local
// de desenvolvimento via SHOW CREATE TABLE. O banco de origem só é lido.
//
// Por que clonar do banco local e não do SCHEMA.sql: o SCHEMA.sql é
// inferido e diverge do banco real; o banco local recebe as migrations
// antes de qualquer deploy, então é a melhor fonte da estrutura vigente.
const mysql = require("mysql2/promise");
const { SOURCE_DB, TEST_DB, HOST, assertSafe } = require("./testDb");

module.exports = async () => {
  assertSafe();

  const conn = await mysql.createConnection({
    host: HOST,
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    multipleStatements: false,
  });

  try {
    const [tables] = await conn.query(
      "SELECT TABLE_NAME AS t FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE'",
      [SOURCE_DB]
    );
    if (tables.length === 0) {
      throw new Error(`Banco de origem ${SOURCE_DB} sem tabelas — suba o MySQL local com o dump.`);
    }

    await conn.query(`DROP DATABASE IF EXISTS \`${TEST_DB}\``);
    await conn.query(`CREATE DATABASE \`${TEST_DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await conn.query("SET FOREIGN_KEY_CHECKS = 0");

    for (const { t } of tables) {
      const [[row]] = await conn.query(`SHOW CREATE TABLE \`${SOURCE_DB}\`.\`${t}\``);
      // AUTO_INCREMENT=N do banco de origem não interessa ao teste.
      const ddl = row["Create Table"].replace(/ AUTO_INCREMENT=\d+/, "");
      await conn.query(`USE \`${TEST_DB}\``);
      await conn.query(ddl);
    }
    await conn.query("SET FOREIGN_KEY_CHECKS = 1");
  } finally {
    await conn.end();
  }
};
