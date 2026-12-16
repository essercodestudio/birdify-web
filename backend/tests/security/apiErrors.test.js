// Erros da API sempre em JSON e com o código certo (2026-12-15).
const request = require("supertest");
const { app } = require("../helpers/http");
const { HOSTS } = require("../helpers/fixtures");

test("rota inexistente devolve 404 em JSON", async () => {
  const res = await request(app).get("/api/nao-existe").set("Host", HOSTS.clubA);
  expect(res.status).toBe(404);
  expect(res.headers["content-type"]).toMatch(/json/);
  expect(res.body.message).toBeTruthy();
});

test("JSON malformado devolve 400, não 500", async () => {
  const res = await request(app).post("/api/auth/login").set("Host", HOSTS.clubA)
    .set("Content-Type", "application/json").send('{"email": ');
  expect(res.status).toBe(400);
  expect(res.headers["content-type"]).toMatch(/json/);
});
