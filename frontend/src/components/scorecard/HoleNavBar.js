// frontend/src/components/scorecard/HoleNavBar.js
// Barra fixa de baixo: voltar para o buraco anterior (B6) e avançar (Buraco 8)
// ou conferir o cartão no fim. Troca de buraco é sempre manual.
import React from "react";
import { LuChevronLeft, LuChevronRight, LuClipboardList } from "react-icons/lu";
import { useSC } from "./scoreStyle";

export default function HoleNavBar({ prevHole, prevDisabled, onPrev, nextLabel, isFinal, onNext }) {
  const SC = useSC();
  return (
    <div
      style={{
        position: "sticky", bottom: 0, zIndex: 5, display: "flex", gap: 8,
        padding: "12px 12px calc(14px + env(safe-area-inset-bottom))",
        borderTop: `1px solid ${SC.line}`, backgroundColor: SC.bg,
      }}
    >
      <button
        type="button"
        onClick={onPrev}
        disabled={prevDisabled}
        aria-label={prevDisabled ? "Sem buraco anterior" : `Voltar para o buraco ${prevHole}`}
        style={{
          flex: 1, height: 54, borderRadius: 14, border: "none", backgroundColor: SC.card,
          color: prevDisabled ? SC.faint : SC.soft, fontWeight: 800, fontSize: 15,
          cursor: prevDisabled ? "default" : "pointer",
          display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
        }}
      >
        <LuChevronLeft size={18} aria-hidden />
        B{prevHole}
      </button>
      <button
        type="button"
        onClick={onNext}
        style={{
          flex: 2, height: 54, borderRadius: 14, border: "none", backgroundColor: SC.accent,
          color: SC.onAccent, fontWeight: 800, fontSize: 15, cursor: "pointer",
          display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
        }}
      >
        {isFinal && <LuClipboardList size={18} aria-hidden />}
        {nextLabel}
        {!isFinal && <LuChevronRight size={18} aria-hidden />}
      </button>
    </div>
  );
}
