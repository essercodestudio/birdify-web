// frontend/src/components/scorecard/scoreStyle.js
// Cores e rótulos da tela de marcação (modelo A1, aprovado em 2026-12-02).
// Paleta Birdify: eagle/HiO amarelo, birdie verde, par cinza, bogey+ vermelho.

export const SC = {
  bg: "#0f172a",
  card: "#1e293b",
  line: "#334155",
  text: "#f8fafc",
  soft: "#cbd5e1",
  muted: "#94a3b8",
  accent: "#22c55e",
  onAccent: "#052e16",
  gold: "#eab308",
  red: "#ef4444",
};

export function scoreKind(strokes, par) {
  const s = Number(strokes);
  const p = Number(par) || 4;
  if (!s) return "empty";
  const d = s - p;
  if (s === 1 || d <= -2) return "eagle";
  if (d === -1) return "birdie";
  if (d === 0) return "par";
  return "bogey";
}

// Bloco colorido do número de tacadas.
export const SCORE_BOX = {
  eagle: { background: "rgba(234,179,8,0.18)", color: "#facc15", border: "1.5px solid rgba(234,179,8,0.6)" },
  birdie: { background: "rgba(74,222,128,0.15)", color: "#4ade80", border: "1.5px solid rgba(74,222,128,0.55)" },
  par: { background: "#273449", color: "#f8fafc", border: "1.5px solid #475569" },
  bogey: { background: "rgba(239,68,68,0.15)", color: "#f87171", border: "1.5px solid rgba(239,68,68,0.55)" },
  empty: { background: SC.bg, color: SC.muted, border: `1.5px dashed ${SC.line}` },
};

export function scoreLabel(strokes, par) {
  const s = Number(strokes);
  const p = Number(par) || 4;
  if (!s) return "Marcar";
  if (s === 1) return "HiO";
  const d = s - p;
  if (d <= -3) return "Albatross";
  if (d === -2) return "Eagle";
  if (d === -1) return "Birdie";
  if (d === 0) return "Par";
  if (d === 1) return "Bogey";
  if (d === 2) return "Duplo";
  if (d === 3) return "Triplo";
  return `+${d}`;
}

// "+2", "E", "−1" (sinal de menos tipográfico).
export function formatToPar(v) {
  if (v === null || v === undefined) return "";
  if (v === 0) return "E";
  return v > 0 ? `+${v}` : `−${Math.abs(v)}`;
}

export function toParPillStyle(v) {
  if (v === 0) return { background: SC.line, color: "#e2e8f0" };
  if (v > 0) return { background: "rgba(239,68,68,0.15)", color: "#f87171" };
  return { background: "rgba(74,222,128,0.15)", color: "#4ade80" };
}

export function initials(name) {
  return String(name || "")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((x) => x[0].toUpperCase())
    .join("");
}

// Cor do avatar estável por id (não depende da ordem na lista).
const AVATARS = [
  { background: "rgba(56,189,248,0.18)", color: "#7dd3fc" },
  { background: "rgba(167,139,250,0.2)", color: "#c4b5fd" },
  { background: "rgba(244,114,182,0.18)", color: "#f9a8d4" },
  { background: "rgba(251,146,60,0.18)", color: "#fdba74" },
  { background: "rgba(45,212,191,0.18)", color: "#5eead4" },
];
export function avatarStyle(id) {
  const n = Math.abs(Number(id) || 0);
  return AVATARS[n % AVATARS.length];
}
