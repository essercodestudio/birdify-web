// frontend/src/components/scorecard/PlayerScoreRow.js
// Linha de um jogador (ou dupla) na marcação — modelo A1: iniciais em círculo,
// nome, HCP + total em relação ao par, e o − [número colorido] + à direita.
// `readOnly` esconde os botões (treino visto por quem não é o marcador).
// `children` aparece embaixo (ResultPicker do modo pontuação por resultado);
// nesse modo o número fica só como leitura e os botões somem.
import React from "react";
import { LuUsers } from "react-icons/lu";
import {
  useSC, scoreBox, scoreKind, scoreLabel, formatToPar, toParPillStyle, initials, avatarStyle,
} from "./scoreStyle";

const stepBtnStyle = (SC) => ({
  width: 46, height: 54, borderRadius: 12, backgroundColor: SC.bg, border: `1px solid ${SC.line}`,
  color: SC.soft, fontSize: 24, fontWeight: 700, cursor: "pointer", padding: 0,
  display: "inline-flex", alignItems: "center", justifyContent: "center", touchAction: "manipulation",
});

export default function PlayerScoreRow({
  id, name, isDupla, detail, toPar, totalText, strokes, par, onMinus, onPlus, readOnly, children,
}) {
  const SC = useSC();
  const stepBtn = stepBtnStyle(SC);
  const kind = scoreKind(strokes, par);
  const box = scoreBox(SC, kind);
  const showButtons = !readOnly && !children;
  const pill = toPar === null || toPar === undefined ? null : toParPillStyle(SC, toPar);

  return (
    <div
      style={{
        backgroundColor: SC.card, borderRadius: 16, padding: "10px 10px 10px 12px",
        display: "flex", flexDirection: "column", gap: 10, textAlign: "left",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
        <div
          aria-hidden
          style={{
            width: 40, height: 40, borderRadius: "50%", flexShrink: 0, fontSize: 14, fontWeight: 800,
            display: "flex", alignItems: "center", justifyContent: "center", ...avatarStyle(id, SC.mode),
          }}
        >
          {isDupla ? <LuUsers size={18} /> : initials(name)}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontSize: 15, fontWeight: 700, color: SC.text, lineHeight: 1.25,
              overflow: "hidden", textOverflow: "ellipsis",
              display: "-webkit-box", WebkitLineClamp: isDupla ? 2 : 1, WebkitBoxOrient: "vertical",
              wordBreak: "break-word",
            }}
          >
            {name}
          </div>
          <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6, marginTop: 3, fontSize: 12, color: SC.muted }}>
            {detail}
            {pill && (
              <span style={{ fontWeight: 800, padding: "1px 6px", borderRadius: 6, fontVariantNumeric: "tabular-nums", ...pill }}>
                {formatToPar(toPar)}{totalText ? ` ${totalText}` : ""}
              </span>
            )}
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 5, flexShrink: 0 }}>
          {showButtons && (
            <button type="button" aria-label={`Uma tacada a menos para ${name}`} onClick={onMinus} style={stepBtn}>
              {"−"}
            </button>
          )}
          <div
            aria-live="polite"
            aria-label={strokes ? `${name}: ${strokes} tacadas, ${scoreLabel(strokes, par)}` : `${name}: sem marcação`}
            style={{
              width: 62, height: 54, borderRadius: 12, boxSizing: "border-box",
              display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", ...box,
            }}
          >
            <span style={{ fontSize: 26, fontWeight: 900, lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>
              {strokes || "–"}
            </span>
            <span style={{ fontSize: 9.5, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.05em", marginTop: 3 }}>
              {strokes ? scoreLabel(strokes, par) : readOnly ? " " : "Marcar"}
            </span>
          </div>
          {showButtons && (
            <button type="button" aria-label={`Uma tacada a mais para ${name}`} onClick={onPlus} style={stepBtn}>
              +
            </button>
          )}
        </div>
      </div>
      {children}
    </div>
  );
}
