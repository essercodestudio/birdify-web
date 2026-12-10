const mysql = require("mysql2");
const path = require("path");

// Garante que o dotenv encontre o arquivo .env usando o caminho absoluto
require("dotenv").config({ path: path.resolve(__dirname, ".env"), quiet: true });

const DB_HOST = process.env.DB_HOST || "localhost";

// mysql2 >= 3.2x recusa, por padrão, buscar a chave RSA do MySQL numa conexão
// sem TLS (proteção contra quem está no meio da rede). O MySQL 8 pede essa
// chave no 1º login de cada usuário depois que o servidor reinicia — sem isto
// o app não conectaria após um restart do MySQL. Só liberamos quando o banco
// está na MESMA máquina (loopback): não existe rede no meio pra interceptar.
// Banco remoto continua bloqueado — aí o certo é usar TLS.
const isLoopback = ["localhost", "127.0.0.1", "::1"].includes(DB_HOST);

const pool = mysql.createPool({
  host: DB_HOST,
  allowPublicKeyRetrieval: isLoopback,
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 20,
  queueLimit: 50,
  timezone: "-03:00",
});

// VPS roda em UTC; sem isso, CURDATE()/NOW() do MySQL viram o dia às 21h BRT
// e o "Treino do Dia" quebra: some do ranking, do lobby e do bloqueio de duplicidade.
pool.on("connection", (connection) => {
  connection.query("SET time_zone = '-03:00'");
});

console.log("✅ Pool de conexões MySQL configurado (fuso BRT)");

// Exporta como promise para usar async/await
module.exports = pool.promise();
