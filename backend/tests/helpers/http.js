// Cliente HTTP dos testes: supertest sobre o `app` (sem abrir porta).
// O clube é escolhido pelo header Host — mesmo caminho de produção
// (req.hostname), sem depender do override por Origin de dev.
const request = require("supertest");
const jwt = require("jsonwebtoken");
const { app } = require("../../server");
const { IDS } = require("./fixtures");

const ROLES = {
  [IDS.adminA]: "ADMIN",
  [IDS.adminB]: "ADMIN",
  [IDS.playerA]: "PLAYER",
  [IDS.playerB]: "PLAYER",
  [IDS.playerB2]: "PLAYER",
};

// Usuários criados dentro de um teste (fora das fixtures) registram o role aqui.
function setRole(userId, role) {
  ROLES[userId] = role;
}

function tokenFor(userId) {
  return jwt.sign({ id: userId, role: ROLES[userId] }, process.env.JWT_SECRET, {
    expiresIn: "5m",
  });
}

// api(host, userId?) → objeto com get/post/put/delete já com Host e Bearer.
function api(host, userId) {
  const wrap = (method) => (url) => {
    let req = request(app)[method](url).set("Host", host);
    if (userId) req = req.set("Authorization", `Bearer ${tokenFor(userId)}`);
    return req;
  };
  return {
    get: wrap("get"),
    post: wrap("post"),
    put: wrap("put"),
    delete: wrap("delete"),
  };
}

module.exports = { api, tokenFor, setRole, app };
