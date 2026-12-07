// frontend/src/components/scorecard/HoleHero.js
// Foto do buraco com número, par e distâncias por tee por cima (modelo A1).
// Sem foto cadastrada: mesmo bloco sem imagem, mais baixo.
// Botão de ampliar abre a foto em tela cheia.
import React, { useEffect, useState } from "react";
import { LuMaximize2, LuX } from "react-icons/lu";
import { mediaUrl } from "../../services/media";
import HoleDistanceBadge from "../HoleDistanceBadge";
import { useSC } from "./scoreStyle";

export default function HoleHero({ hole, holeNumber, totalHoles = 18, slotMap }) {
  const SC = useSC();
  const [open, setOpen] = useState(false);
  const [broken, setBroken] = useState(false);
  const imagePath = hole?.image_path;
  const hasPhoto = !!imagePath && !broken;
  // Sobre a foto (degradê escuro) o texto é sempre claro; sem foto segue o tema.
  const heroText = hasPhoto ? "#f8fafc" : SC.text;
  const heroSoft = hasPhoto ? "#cbd5e1" : SC.soft;

  useEffect(() => { setBroken(false); }, [imagePath]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div style={{ padding: "0 12px 10px" }}>
      <div
        style={{
          position: "relative", height: hasPhoto ? 184 : 108, borderRadius: 18,
          overflow: "hidden", backgroundColor: SC.card, textAlign: "left",
        }}
      >
        {hasPhoto && (
          <>
            <img
              src={mediaUrl(imagePath)}
              alt={`Foto do buraco ${holeNumber}`}
              onError={() => setBroken(true)}
              style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
            />
            <div
              aria-hidden
              style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, rgba(15,23,42,0) 30%, rgba(15,23,42,0.94) 100%)" }}
            />
            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-label={`Ampliar foto do buraco ${holeNumber}`}
              style={{
                position: "absolute", top: 10, right: 10, width: 44, height: 44, borderRadius: 12,
                border: "none", backgroundColor: "rgba(15,23,42,0.72)", color: "#f8fafc", cursor: "pointer",
                display: "inline-flex", alignItems: "center", justifyContent: "center",
              }}
            >
              <LuMaximize2 size={18} aria-hidden />
            </button>
          </>
        )}
        <div
          style={{
            position: "absolute", left: 14, right: 14, bottom: 12,
            display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 10,
          }}
        >
          <div style={{ flexShrink: 0 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: heroSoft, textTransform: "uppercase", letterSpacing: "0.08em" }}>
              Buraco
            </div>
            <div style={{ fontSize: 42, fontWeight: 900, lineHeight: 0.95, letterSpacing: "-0.03em", color: heroText, fontVariantNumeric: "tabular-nums" }}>
              {holeNumber}
              <span style={{ fontSize: 14, fontWeight: 600, color: heroSoft, letterSpacing: 0, marginLeft: 6 }}>de {totalHoles}</span>
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6, minWidth: 0 }}>
            <span
              style={{
                fontSize: 13, fontWeight: 800, padding: "6px 11px", borderRadius: 8,
                backgroundColor: SC.accent, color: SC.onAccent,
              }}
            >
              Par {hole?.par || "—"}
            </span>
            <HoleDistanceBadge hole={hole} slotMap={slotMap} />
          </div>
        </div>
      </div>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Foto do buraco ${holeNumber}`}
          onClick={() => setOpen(false)}
          style={{
            position: "fixed", inset: 0, backgroundColor: "rgba(15,23,42,0.95)", zIndex: 10000,
            display: "flex", alignItems: "center", justifyContent: "center", padding: 20,
          }}
        >
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Fechar"
            style={{
              position: "absolute", top: 16, right: 16, width: 44, height: 44, borderRadius: "50%",
              backgroundColor: SC.card, border: `1px solid ${SC.line}`, color: SC.text, cursor: "pointer",
              display: "flex", alignItems: "center", justifyContent: "center",
            }}
          >
            <LuX size={22} aria-hidden />
          </button>
          <img
            src={mediaUrl(imagePath)}
            alt={`Buraco ${holeNumber}`}
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: "100%", maxHeight: "100%", borderRadius: 12, objectFit: "contain" }}
          />
        </div>
      )}
    </div>
  );
}
