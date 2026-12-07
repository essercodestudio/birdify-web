// frontend/src/hooks/useBirdifyTheme.js
// Retorna a paleta unificada do Birdify, substituindo accent e bg pelas cores
// dinâmicas do clube (white-label) quando definidas.
//
// Como usar:
//   const theme = useBirdifyTheme();
//   <div style={{ backgroundColor: theme.card, color: theme.textMain }}>...
//
// theme.accent = cor primária do clube (fallback verde #22c55e)
// theme.bg     = cor de fundo do clube (fallback #0f172a)
// theme.accentContrast = cor do texto ideal sobre theme.accent (branco ou preto)
import { useContext, useEffect, useMemo, useState } from "react";
import { ThemeContext } from "../App";

// ── Design tokens (aprovados na auditoria de identidade visual) ──────────────
// Tipografia: objetos prontos pra spread — <h1 style={{ ...theme.text.h1 }}>.
// display (800) é só pra números grandes (score, HI); h1 (700) é título de
// página — pesos separados de propósito pra não competirem na mesma tela.
const TEXT = {
  display:  { fontSize: 32, fontWeight: 800, lineHeight: 1.15 },
  h1:       { fontSize: 24, fontWeight: 700, lineHeight: 1.2 },
  h2:       { fontSize: 20, fontWeight: 700, lineHeight: 1.25 },
  h3:       { fontSize: 16, fontWeight: 700, lineHeight: 1.3 },
  body:     { fontSize: 14, lineHeight: 1.5 },
  caption:  { fontSize: 12, lineHeight: 1.4 },
  overline: { fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: 1 },
};

// Escala de espaçamento: usar sempre um destes valores (px).
// space[1]=4, space[2]=8, space[3]=12, space[4]=16, space[5]=24, space[6]=32, space[7]=48
const SPACE = [0, 4, 8, 12, 16, 24, 32, 48];

// Raio: sm = botões/inputs/chips, md = cards/modais, pill = badges redondos.
const RADIUS = { sm: 8, md: 12, pill: 999 };

// Sombra: só dois níveis. sm = cards; lg = modais/drawer/toast. Sem glow colorido.
const SHADOW = {
  sm: "0 1px 3px rgba(0, 0, 0, 0.3)",
  lg: "0 12px 32px rgba(0, 0, 0, 0.45)",
};

const FONT = "'Inter', -apple-system, 'Segoe UI', Roboto, sans-serif";

// Paletas. Escura é o padrão histórico; clara foi pedida em 2026-12-05 (o
// Super Admin escolhe por clube: escuro, claro ou automático = segue o celular).
// Tokens semânticos (textSub, successText, dangerText, goldText, surfaceDeep)
// existem pra NENHUMA tela precisar escrever cor fixa: cada um tem a versão
// certa pra cada fundo, sempre com contraste >= 4.5.
const DARK = {
  mode:        "dark",
  bg:          "#0f172a",
  card:        "#1e293b",
  cardLight:   "#334155",
  border:      "#334155",
  surfaceDeep: "#0f172a",   // fundo "afundado" (grade de buracos, inputs)
  accent:      "#22c55e",
  gold:        "#eab308",
  info:        "#38bdf8",
  danger:      "#ef4444",
  textMain:    "#f8fafc",
  textSub:     "#cbd5e1",   // texto secundário forte
  textMuted:   "#94a3b8",
  successText: "#4ade80",   // birdie / saldo negativo
  dangerText:  "#f87171",   // bogey / erro em texto
  goldText:    "#eab308",   // eagle / HiO
  onDark:      "#f8fafc",
  whatsapp:    "#25D366",
  sidebar:     "#0b1222",
};
const LIGHT = {
  mode:        "light",
  bg:          "#f1f5f9",
  card:        "#ffffff",
  cardLight:   "#e2e8f0",
  border:      "#cbd5e1",
  surfaceDeep: "#f8fafc",
  accent:      "#16a34a",
  gold:        "#ca8a04",
  info:        "#0284c7",
  danger:      "#dc2626",
  textMain:    "#0f172a",
  textSub:     "#334155",
  textMuted:   "#475569",
  successText: "#15803d",
  dangerText:  "#b91c1c",
  goldText:    "#a16207",
  onDark:      "#f8fafc",
  whatsapp:    "#25D366",
  sidebar:     "#ffffff",
};
// Escolhe a cor do texto sobre um fundo na cor do clube (botão preenchido).
// Usa a razão de contraste WCAG: compara texto quase-preto e branco e fica com
// o que lê melhor. (A versão antiga usava "brilho percebido" e errava no verde
// padrão #22c55e — texto branco com contraste 2,3, ilegível no sol.)
const DARK_TEXT = "#0b1220";
function relLum(hex) {
  let h = hex.replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const ch = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}
const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
export function pickContrast(hex) {
  if (!hex || !/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(hex)) return DARK_TEXT;
  const l = relLum(hex);
  return ratio(l, relLum(DARK_TEXT)) >= ratio(l, 1) ? DARK_TEXT : "#fff";
}

// Gera versão "alpha" do accent (usada em overlays sutis)
function accentAlpha(hex, alpha) {
  let h = (hex || "#22c55e").replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// Escurece/clareia a cor do clube até ela ler bem como TEXTO sobre o fundo.
function mix(hex, target, t) {
  let h = hex.replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const a = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  const b = target === "black" ? [0, 0, 0] : [255, 255, 255];
  const r = a.map((v, i) => Math.round(v + (b[i] - v) * t));
  return "#" + r.map((v) => v.toString(16).padStart(2, "0")).join("");
}
export function readableOn(hex, bgHex) {
  if (!hex || !/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(hex)) return hex;
  const bgL = relLum(bgHex);
  const toward = bgL > 0.5 ? "black" : "white";
  let c = hex;
  for (let i = 1; i <= 10 && ratio(relLum(c), bgL) < 4.5; i++) c = mix(hex, toward, i * 0.08);
  return c;
}

// "auto" segue o tema do aparelho e reage se a pessoa trocar com o app aberto.
function useSystemDark() {
  const q = typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  const [dark, setDark] = useState(q ? q.matches : true);
  useEffect(() => {
    if (!q) return undefined;
    const on = (e) => setDark(e.matches);
    q.addEventListener ? q.addEventListener("change", on) : q.addListener(on);
    return () => (q.removeEventListener ? q.removeEventListener("change", on) : q.removeListener(on));
  }, [q]);
  return dark;
}

export function resolveMode(themeMode, systemDark) {
  if (themeMode === "light") return "light";
  if (themeMode === "auto") return systemDark ? "dark" : "light";
  return "dark";
}

export function buildTheme(club, mode) {
  const pal = mode === "light" ? LIGHT : DARK;
  const accent = club?.primary_color || pal.accent;
  // Cor de fundo personalizada só vale no tema escuro (é um tom escuro da marca).
  const bg = mode === "dark" && club?.background_color ? club.background_color : pal.bg;
  return {
    ...pal,
    font: FONT,
    text: TEXT,
    space: SPACE,
    radius: RADIUS,
    shadow: mode === "light"
      ? { sm: "0 1px 3px rgba(15, 23, 42, 0.08)", lg: "0 12px 32px rgba(15, 23, 42, 0.18)" }
      : SHADOW,
    accent,
    bg,
    accentText: readableOn(accent, pal.card),
    accentContrast: pickContrast(accent),
    accentSoft: accentAlpha(accent, 0.15),
    accentSofter: accentAlpha(accent, 0.08),
    chartAreaFrom: accentAlpha(accent, 0.4),
    chartAreaTo: accentAlpha(accent, 0),
  };
}

export function useBirdifyTheme() {
  const club = useContext(ThemeContext);
  const systemDark = useSystemDark();
  const mode = resolveMode(club?.theme_mode, systemDark);
  return useMemo(
    () => buildTheme(club, mode),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [club?.primary_color, club?.background_color, mode]
  );
}
