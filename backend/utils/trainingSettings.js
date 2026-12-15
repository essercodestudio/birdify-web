// backend/utils/trainingSettings.js
// Configuração do treino do dia por clube (2026-12-15): o admin escolhe se o
// marcador informa o handicap antes de começar e quais categorias aparecem no
// ranking do dia. Guardado em clubs.training_ask_handicap / training_categories.
//
// As chaves são os NOMES EXATOS das abas do ranking — o frontend filtra com
// utils/categories.js (applyCategoryFilter). Mudou nome lá? Muda aqui também.

const NET = [
  "Masculino Net (M1) - 0 a 8.5", "Masculino Net (M2) - 8.6 a 14.0",
  "Masculino Net (M3) - 14.1 a 22.1", "Masculino Net (M4) - 22.2 a 36.4",
  "Feminino Net (F1) - 0 a 16.1", "Feminino Net (F2) - 16.1 a 23.7",
  "Feminino Net (F3) - 23.8 a 36.4",
];

// Ordem = ordem das abas no ranking.
const TRAINING_CATEGORIES = [
  "ABSOLUTO", "Masculino", "Feminino",
  "Masculino Gross (M0)", ...NET.slice(0, 4),
  "Feminino Gross (F0)", ...NET.slice(4),
];

// Padrão (clube que nunca configurou): o comportamento que já existia.
const DEFAULT_CATEGORIES = TRAINING_CATEGORIES.filter((c) => c !== "Masculino" && c !== "Feminino");

const needsHandicap = (c) => NET.includes(c);

function parseList(raw) {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === "string") {
    try { const v = JSON.parse(raw); return Array.isArray(v) ? v : null; } catch (_) { return null; }
  }
  return null;
}

// Lê do objeto do clube (req.club, SELECT *). Coluna ausente (migration ainda
// não aplicada) → padrão antigo, nada quebra.
function readSettings(club) {
  const ask = club?.training_ask_handicap;
  const askHandicap = ask === undefined || ask === null ? true : Number(ask) === 1;
  const stored = parseList(club?.training_categories);
  const chosen = stored
    ? TRAINING_CATEGORIES.filter((c) => stored.includes(c)) // ordem canônica, ignora lixo
    : DEFAULT_CATEGORIES;
  // Sem handicap, categoria Net não faz sentido (todo mundo cairia na faixa 0).
  let categories = askHandicap ? chosen : chosen.filter((c) => !needsHandicap(c));
  if (categories.length === 0) categories = ["ABSOLUTO"];
  return { ask_handicap: askHandicap, categories, saved_categories: chosen };
}

module.exports = { TRAINING_CATEGORIES, DEFAULT_CATEGORIES, needsHandicap, readSettings, parseList };
