// frontend/src/components/scorecard/scoreStyle.js
// Cores e rótulos da tela de marcação (modelo A1, aprovado em 2026-12-02).
// Paleta Birdify: eagle/HiO amarelo, birdie verde, par cinza, bogey+ vermelho.

import { useMemo } from "react";
import { useBirdifyTheme } from "../../hooks/useBirdifyTheme";

// Paleta da tela de marcação derivada do tema do clube (escuro/claro).
// Uso: const SC = useSC();  — mesmas chaves de antes.
export function scFromTheme(t) {
  const light = t.mode === "light";
  return {
    mode: t.mode,
    bg: t.bg,
    card: t.card,
    line: t.border,
    text: t.textMain,
    soft: t.textSub,
    muted: t.textMuted,
    faint: t.textMuted,
    accent: t.accent,
    onAccent: t.accentContrast,
    gold: t.goldText,
    red: t.danger,
    parBg: light ? "#f1f5f9" : "#273449",
    parBorder: light ? "#94a3b8" : "#475569",
    successText: t.successText,
    dangerText: t.dangerText,
    eagleText: light ? "#a16207" : "#facc15",
  };
}
export function useSC() {
  const t = useBirdifyTheme();
  return useMemo(() => scFromTheme(t), [t]);
}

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
export function scoreBox(SC, kind) {
  const boxes = {
    eagle: { background: "rgba(234,179,8,0.18)", color: SC.eagleText, border: "1.5px solid rgba(234,179,8,0.6)" },
    birdie: { background: "rgba(74,222,128,0.15)", color: SC.successText, border: "1.5px solid rgba(74,222,128,0.55)" },
    par: { background: SC.parBg, color: SC.text, border: `1.5px solid ${SC.parBorder}` },
    bogey: { background: "rgba(239,68,68,0.15)", color: SC.dangerText, border: "1.5px solid rgba(239,68,68,0.55)" },
    empty: { background: SC.bg, color: SC.muted, border: `1.5px dashed ${SC.line}` },
  };
  return boxes[kind] || boxes.empty;
}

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

export function toParPillStyle(SC, v) {
  if (v === 0) return { background: SC.line, color: SC.soft };
  if (v > 0) return { background: "rgba(239,68,68,0.15)", color: SC.dangerText };
  return { background: "rgba(74,222,128,0.15)", color: SC.successText };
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
const AVATARS_LIGHT = ["#0369a1", "#6d28d9", "#be185d", "#c2410c", "#0f766e"];
export function avatarStyle(id, mode) {
  const n = Math.abs(Number(id) || 0);
  const a = AVATARS[n % AVATARS.length];
  return mode === "light" ? { ...a, color: AVATARS_LIGHT[n % AVATARS.length] } : a;
}
