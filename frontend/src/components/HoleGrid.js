// frontend/src/components/HoleGrid.js
// Grade Ida/Volta com cada buraco colorido — o mesmo desenho do ranking do
// treino (TrainingLeaderboard), que o usuário pediu para manter (2026-11-24).
// Eagle/HiO amarelo · Birdie verde · Par cinza · Bogey+ vermelho.
//
// Props: holes = [{ hole_number, strokes, par }]  (buraco sem jogada vira "-")
import React from "react";
import { useBirdifyTheme } from "../hooks/useBirdifyTheme";

function cor(t, strokes, par) {
  const s = Number(strokes);
  const p = Number(par) || 4;
  const light = t.mode === "light";
  if (!s) return { bg: t.cardLight, color: t.textMuted, border: t.cardLight };
  const d = s - p;
  if (s === 1 || d <= -2) return { bg: "rgba(234,179,8,0.25)", color: t.goldText, border: t.gold };
  if (d === -1) return { bg: "rgba(74,222,128,0.2)", color: t.successText, border: t.successText };
  if (d === 0) return { bg: light ? "rgba(15,23,42,0.04)" : "rgba(203,213,225,0.07)", color: t.textSub, border: light ? "#94a3b8" : "#475569" };
  return { bg: "rgba(239,68,68,0.2)", color: t.dangerText, border: t.danger };
}

const legenda = (t) => [
  { color: t.goldText, label: "Eagle / HiO" },
  { color: t.successText, label: "Birdie" },
  { color: t.textSub, label: "Par" },
  { color: t.dangerText, label: "Bogey+" },
];

export default function HoleGrid({ holes = [] }) {
  const t = useBirdifyTheme();
  const byHole = new Map(holes.map((h) => [Number(h.hole_number), h]));
  const nove = (from) => (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(9, 1fr)", gap: 4, marginBottom: 10 }}>
      {Array.from({ length: 9 }, (_, i) => from + i).map((n) => {
        const h = byHole.get(n);
        const par = Number(h?.par) || 4;
        const { bg, color, border } = cor(t, h?.strokes, par);
        return (
          <div key={n} style={{ backgroundColor: bg, border: `1px solid ${border}`, borderRadius: 6, padding: "5px 2px", textAlign: "center" }}>
            <div style={{ fontSize: 9, color: t.textMuted, fontWeight: "bold" }}>B{n}</div>
            <div style={{ fontSize: 8, color: t.textMuted, marginBottom: 2 }}>P{par}</div>
            <div style={{ fontSize: 15, fontWeight: 900, color }}>{h?.strokes || "-"}</div>
          </div>
        );
      })}
    </div>
  );

  return (
    <div style={{ backgroundColor: t.surfaceDeep, padding: 12, borderRadius: 8 }}>
      <div style={{ fontSize: 10, color: t.textMuted, fontWeight: "bold", marginBottom: 6, textAlign: "left" }}>IDA (FRONT 9)</div>
      {nove(1)}
      <div style={{ fontSize: 10, color: t.textMuted, fontWeight: "bold", marginBottom: 6, textAlign: "left" }}>VOLTA (BACK 9)</div>
      {nove(10)}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 10, paddingTop: 10, borderTop: `1px solid ${t.border}` }}>
        {legenda(t).map(({ color, label }) => (
          <div key={label} style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <div style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: color, flexShrink: 0 }} />
            <span style={{ fontSize: 10, color: t.textMuted }}>{label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
