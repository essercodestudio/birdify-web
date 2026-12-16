// Categoria criada no torneio com faixa de handicap própria (2026-12-15).
// Regra: faixa lida do nome; divisa (ex.: 16 em "0 a 16" e "16 a 32") fica na
// categoria de baixo. As 9 categorias padrão seguem o mesmo formato.
const db = require("../../db");
const { api } = require("../helpers/http");
const { IDS, HOSTS, resetDb } = require("../helpers/fixtures");
const { parseCategory, inCategory, cleanCategories } = require("../../utils/customCategory");

const M1 = "Masculino Net (M1) - 0 a 16";
const M2 = "Masculino Net (M2) - 16 a 32";
const tabs = [M1, M2];
const homem = (handicap) => ({ gender: "M", handicap });

describe("leitura da categoria", () => {
  test("lê gênero, tipo, sigla e faixa", () => {
    expect(parseCategory(M1)).toEqual({ gender: "M", net: true, code: "M1", min: 0, max: 16 });
    expect(parseCategory("Livre Gross (L1)")).toEqual({ gender: null, net: false, code: "L1", min: null, max: null });
    expect(parseCategory("Sênior")).toBeNull();
  });

  test("divisa fica na categoria de baixo", () => {
    expect(inCategory(homem(16), M1, tabs)).toBe(true);
    expect(inCategory(homem(16), M2, tabs)).toBe(false);
    expect(inCategory(homem(16.1), M2, tabs)).toBe(true);
    expect(inCategory(homem(0), M1, tabs)).toBe(true);
    expect(inCategory(homem(32), M2, tabs)).toBe(true);
    expect(inCategory(homem(33), M2, tabs)).toBe(false);
    // sem a M1 no torneio, o 16 entra na M2
    expect(inCategory(homem(16), M2, [M2])).toBe(true);
  });

  test("gênero: masculina não pega mulher; livre pega todos", () => {
    expect(inCategory({ gender: "F", handicap: 5 }, M1, tabs)).toBe(false);
    expect(inCategory({ gender: "F", handicap: 5 }, "Livre Net (L1) - 0 a 16", [])).toBe(true);
  });

  test("categorias padrão continuam com as mesmas faixas", () => {
    const m2 = "Masculino Net (M2) - 8.6 a 14.0";
    expect(inCategory(homem(8.5), "Masculino Net (M1) - 0 a 8.5", [])).toBe(true);
    expect(inCategory(homem(8.5), m2, [])).toBe(false);
    expect(inCategory(homem(14), m2, [])).toBe(true);
    expect(inCategory(homem(30), "Masculino Gross (M0)", [])).toBe(true);
  });

  test("validação da lista", () => {
    expect(cleanCategories([M1, M1, " ", M2]).categories).toEqual([M1, M2]);
    expect(cleanCategories(["Masculino Net (M9) - 20 a 10"]).error).toMatch(/Faixa/);
    expect(cleanCategories(["Masculino Net (M9) - 0 a 60"]).error).toMatch(/Faixa/);
    expect(cleanCategories(["x".repeat(101)]).error).toMatch(/longo/);
  });
});

describe("torneio com categoria criada", () => {
  beforeEach(resetDb);

  const payload = (categories) => ({
    name: "Torneio faixa própria", start_date: "2027-01-20", course_id: IDS.courseA, categories,
  });

  test("salva a categoria criada e recusa faixa invertida", async () => {
    const ok = await api(HOSTS.clubA, IDS.adminA).post("/api/tournaments/create").send(payload([M1, M2]));
    expect(ok.status).toBe(200);
    const [rows] = await db.query("SELECT name FROM tournament_categories WHERE tournament_id = ? ORDER BY id", [ok.body.id]);
    expect(rows.map((r) => r.name)).toEqual([M1, M2]);

    const bad = await api(HOSTS.clubA, IDS.adminA).post("/api/tournaments/create")
      .send(payload(["Masculino Net (M1) - 16 a 0"]));
    expect(bad.status).toBe(400);
  });
});
