// Fecha o pool MySQL ao fim de cada arquivo, senão o jest não encerra.
afterAll(async () => {
  await require("../../db").end();
});
