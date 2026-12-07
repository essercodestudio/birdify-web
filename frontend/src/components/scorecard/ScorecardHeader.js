// frontend/src/components/scorecard/ScorecardHeader.js
// Cabeçalho da tela de marcação (torneio e treino): voltar, nome, situação da
// sincronização ("Salvo" / "Sincronizando" / "Aguardando conexão"), rodada e
// atalho pro ranking.
import React from "react";
import { LuChevronLeft, LuTrophy } from "react-icons/lu";
import { useSC } from "./scoreStyle";

function SyncStatus({ status }) {
  const SC = useSC();
  if (!status) return null;
  const { online, pending = 0, syncing } = status;
  let color = SC.successText;
  let text = "Salvo";
  let pulse = false;
  if (!online) {
    color = SC.dangerText;
    text = `Aguardando conexão${pending > 0 ? ` (${pending})` : ""}`;
    pulse = true;
  } else if (pending > 0 || syncing) {
    color = SC.eagleText;
    text = `Sincronizando${pending > 0 ? ` (${pending})` : ""}`;
    pulse = true;
  }
  return (
    <span
      role="status"
      style={{ display: "inline-flex", alignItems: "center", gap: 5, color, fontWeight: 700, whiteSpace: "nowrap" }}
    >
      <span
        aria-hidden
        style={{
          width: 6, height: 6, borderRadius: "50%", backgroundColor: color,
          animation: pulse ? "birdifyScPulse 1.5s infinite" : "none",
        }}
      />
      {text}
    </span>
  );
}

export default function ScorecardHeader({ title, subtitle, syncStatus, roundLabel, onBack, onRanking, note }) {
  const SC = useSC();
  return (
    <header
      style={{
        display: "flex", alignItems: "center", gap: 10,
        padding: "14px 14px 12px", borderBottom: `1px solid ${SC.line}`,
      }}
    >
      <style>{"@keyframes birdifyScPulse{0%,100%{opacity:1}50%{opacity:.3}}"}</style>
      <button
        type="button"
        onClick={onBack}
        aria-label="Voltar"
        style={{
          width: 44, height: 44, borderRadius: 12, border: "none", flexShrink: 0,
          backgroundColor: SC.card, color: SC.soft, cursor: "pointer",
          display: "inline-flex", alignItems: "center", justifyContent: "center",
        }}
      >
        <LuChevronLeft size={22} aria-hidden />
      </button>
      <div style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
        <div style={{ fontSize: 16, fontWeight: 700, color: SC.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {title}
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center", fontSize: 12, color: SC.muted, marginTop: 2, minWidth: 0 }}>
          {subtitle && (
            <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", minWidth: 0 }}>{subtitle}</span>
          )}
          <SyncStatus status={syncStatus} />
          {note}
        </div>
      </div>
      {roundLabel && (
        <span
          style={{
            fontSize: 11, fontWeight: 700, padding: "4px 9px", borderRadius: 999, flexShrink: 0,
            backgroundColor: "rgba(234,179,8,0.15)", color: SC.gold, border: "1px solid rgba(234,179,8,0.35)",
          }}
        >
          {roundLabel}
        </span>
      )}
      {onRanking && (
        <button
          type="button"
          onClick={onRanking}
          aria-label="Ranking"
          title="Ranking"
          style={{
            width: 44, height: 44, borderRadius: 12, border: "none", flexShrink: 0,
            backgroundColor: SC.card, color: SC.gold, cursor: "pointer",
            display: "inline-flex", alignItems: "center", justifyContent: "center",
          }}
        >
          <LuTrophy size={20} aria-hidden />
        </button>
      )}
    </header>
  );
}
