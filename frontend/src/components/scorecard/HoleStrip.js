// frontend/src/components/scorecard/HoleStrip.js
// Faixa de buracos no topo da marcação. Buraco atual com borda verde, ponto
// verde nos já marcados por todos. Só dá pra pular para buracos já abertos
// (playedHoles) — avançar para um buraco novo continua sendo pelo botão de
// baixo, que confere se todos foram marcados.
import React, { useEffect, useRef } from "react";
import { useSC } from "./scoreStyle";

export default function HoleStrip({ total = 18, current, isDone, canOpen, onSelect }) {
  const SC = useSC();
  const ref = useRef(null);

  // Mantém o buraco atual visível quando muda.
  useEffect(() => {
    const el = ref.current?.querySelector(`[data-hole="${current}"]`);
    if (el && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
    }
  }, [current]);

  return (
    <nav
      ref={ref}
      aria-label="Buracos"
      className="birdify-hole-strip"
      style={{ display: "flex", gap: 6, padding: "12px 14px 10px", overflowX: "auto", scrollbarWidth: "none" }}
    >
      <style>{".birdify-hole-strip::-webkit-scrollbar{display:none}"}</style>
      {Array.from({ length: total }, (_, i) => i + 1).map((n) => {
        const cur = n === current;
        const done = isDone(n);
        const open = cur || canOpen(n);
        return (
          <button
            key={n}
            type="button"
            data-hole={n}
            disabled={!open}
            aria-current={cur ? "true" : undefined}
            aria-label={`Buraco ${n}${done ? ", marcado" : ""}`}
            onClick={() => open && !cur && onSelect(n)}
            style={{
              flexShrink: 0, width: 36, height: 42, borderRadius: 10, position: "relative",
              fontSize: 13, fontWeight: 800, padding: 0, fontVariantNumeric: "tabular-nums",
              cursor: open && !cur ? "pointer" : "default",
              border: `1.5px solid ${cur ? SC.accent : "transparent"}`,
              backgroundColor: cur ? "rgba(34,197,94,0.12)" : SC.card,
              color: cur ? SC.text : open ? SC.soft : SC.faint,
            }}
          >
            {n}
            {done && (
              <span
                aria-hidden
                style={{
                  position: "absolute", bottom: 5, left: "50%", marginLeft: -2,
                  width: 4, height: 4, borderRadius: "50%", backgroundColor: SC.accent,
                }}
              />
            )}
          </button>
        );
      })}
    </nav>
  );
}
