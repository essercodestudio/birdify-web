// backend/utils/customCategory.js
// Categoria com faixa de handicap no nome (2026-12-15). Espelho de
// frontend/src/utils/categories.js (parseCategory / applyCategoryFilter) —
// mudou lá, muda aqui. Usado no Excel do torneio e na validação ao salvar.
// Formato: "<Masculino|Feminino|Livre> <Net|Gross> (<sigla>)[ - <de> a <até>]"
const CATEGORY_RE = /^(Masculino|Feminino|Livre) (Net|Gross) \(([^()]{1,12})\)(?: - (\d+(?:\.\d+)?) a (\d+(?:\.\d+)?))?$/;

function parseCategory(name) {
  const m = CATEGORY_RE.exec(String(name || "").trim());
  if (!m) return null;
  return {
    gender: m[1] === "Masculino" ? "M" : m[1] === "Feminino" ? "F" : null,
    net: m[2] === "Net",
    code: m[3],
    min: m[4] !== undefined ? Number(m[4]) : null,
    max: m[5] !== undefined ? Number(m[5]) : null,
  };
}

const genderOf = (p) => {
  const sx = p.gender || p.sexo || "M";
  return sx === "F" || sx === "Feminino" ? "F" : "M";
};

// Jogador está na categoria? Divisa (handicap == início e outra aba do mesmo
// gênero/tipo termina ali) fica na categoria de BAIXO.
function inCategory(p, name, allTabs = []) {
  const cat = typeof name === "string" ? parseCategory(name) : name;
  if (!cat) return null; // não é do formato: quem chamou usa a regra antiga
  if (cat.gender && genderOf(p) !== cat.gender) return false;
  if (cat.min === null) return true;
  const hc = parseFloat(p.handicap) || 0;
  if (hc < cat.min || hc > cat.max) return false;
  if (hc === cat.min) {
    const lower = allTabs.some((t) => {
      const o = parseCategory(t);
      return o && o.gender === cat.gender && o.net === cat.net &&
        o.min !== null && o.max === cat.min && o.min < cat.min;
    });
    if (lower) return false;
  }
  return true;
}

// Limpa a lista que veio do cliente: só texto, sem repetição, até 100 chars
// (tamanho da coluna). Categoria no formato com faixa precisa ter de <= até.
function cleanCategories(list) {
  if (!Array.isArray(list)) return { categories: [] };
  const out = [];
  for (const raw of list) {
    const name = String(raw ?? "").trim();
    if (!name) continue;
    if (name.length > 100) return { error: "Nome de categoria muito longo (máx. 100 caracteres)." };
    const c = parseCategory(name);
    if (c && c.min !== null && (c.min > c.max || c.max > 54)) {
      return { error: `Faixa de handicap inválida em "${name}".` };
    }
    if (!out.includes(name)) out.push(name);
  }
  return { categories: out };
}

module.exports = { parseCategory, inCategory, cleanCategories };
