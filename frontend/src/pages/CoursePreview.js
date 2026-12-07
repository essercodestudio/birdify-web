// frontend/src/pages/CoursePreview.js
// Visualização pública do campo — grid de buracos com par colorido, distância e foto.
// Rota /campo/:courseId — não exige login (mas filtra pelo clube via Detetive de Domínios).
import React, { useEffect, useState } from "react";
import { useBirdifyTheme } from "../hooks/useBirdifyTheme";
import { useParams } from "react-router-dom";
import api from "../services/api";
import { mediaUrl } from "../services/media";
import HoleDistanceBadge from "../components/HoleDistanceBadge";
import { LuArrowLeft, LuMapPin, LuX, LuFlag } from "react-icons/lu";
import { useGoBack } from "../utils/useGoBack";

// Paleta derivada do tema do clube (escuro/claro) — 2026-12-05.
const makeTheme = (birdTheme) => ({ ...birdTheme, gold: birdTheme.goldText,
  bg: birdTheme.bg,
  card: birdTheme.card,
  cardLight: birdTheme.cardLight,
  accent: birdTheme.mode === "light" ? "#15803d" : "#22c55e",
  textMain: birdTheme.textMain,
  textMuted: birdTheme.textMuted,
});

const parColor = (theme, par) => {
  const p = Number(par);
  if (p === 3) return theme.info;
  if (p === 5) return theme.gold;
  return theme.accent;
};

export default function CoursePreview() {
  const theme = makeTheme(useBirdifyTheme());
  const backBtnStyle = backBtnStyleT(theme);
  const { courseId } = useParams();
  const goBack = useGoBack("/");
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [zoomHole, setZoomHole] = useState(null);

  useEffect(() => {
    let alive = true;
    api.get(`/courses/${courseId}/preview`)
      .then((r) => { if (alive) setData(r.data); })
      .catch((e) => { if (alive) setErr(e.response?.data?.error || "Campo não encontrado."); });
    return () => { alive = false; };
  }, [courseId]);

  useEffect(() => {
    if (!zoomHole) return;
    const onKey = (e) => { if (e.key === "Escape") setZoomHole(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [zoomHole]);

  if (err) {
    return (
      <div style={{ backgroundColor: theme.bg, minHeight: "100vh", color: theme.textMain, padding: 24 }}>
        <button onClick={goBack} style={backBtnStyle}>
          <LuArrowLeft size={16} /> Voltar
        </button>
        <div style={{ marginTop: 24, color: theme.textMuted }}>{err}</div>
      </div>
    );
  }

  if (!data) {
    return (
      <div style={{ backgroundColor: theme.bg, minHeight: "100vh", color: theme.textMain, display: "flex", alignItems: "center", justifyContent: "center" }}>
        Carregando campo...
      </div>
    );
  }

  const { course, holes } = data;

  return (
    <div style={{ backgroundColor: theme.bg, minHeight: "100vh", color: theme.textMain, padding: "16px 12px 40px" }}>
      <div style={{ maxWidth: 1100, margin: "0 auto" }}>
        <button onClick={goBack} style={backBtnStyle}>
          <LuArrowLeft size={16} /> Voltar
        </button>

        <div style={{ marginTop: 16, marginBottom: 20 }}>
          <h1 style={{ margin: 0, fontSize: 24, display: "flex", alignItems: "center", gap: 8 }}>
            <LuFlag size={22} color={theme.accent} />
            {course.name}
          </h1>
          {(course.city || course.state) && (
            <div style={{ display: "flex", alignItems: "center", gap: 6, color: theme.textMuted, marginTop: 6, fontSize: 14 }}>
              <LuMapPin size={14} />
              {[course.city, course.state].filter(Boolean).join(" · ")}
            </div>
          )}
        </div>

        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))",
          gap: 12,
        }}>
          {holes.map((h) => (
            <div key={h.hole_number} style={{
              backgroundColor: theme.card,
              border: `1px solid ${theme.cardLight}`,
              borderRadius: 14,
              padding: 12,
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 22, fontWeight: 900, color: theme.textMain }}>
                  {h.hole_number}
                </span>
                <span style={{
                  backgroundColor: parColor(theme, h.par),
                  color: "#0b1220",
                  padding: "3px 10px",
                  borderRadius: 999,
                  fontSize: 12,
                  fontWeight: 800,
                  letterSpacing: 0.5,
                }}>
                  PAR {h.par}
                </span>
              </div>

              <div>
                <HoleDistanceBadge hole={h} compact={false} />
              </div>

              {h.image_path ? (
                <button
                  type="button"
                  onClick={() => setZoomHole(h)}
                  style={{
                    padding: 0,
                    border: `1px solid ${theme.cardLight}`,
                    borderRadius: 10,
                    overflow: "hidden",
                    cursor: "pointer",
                    background: "transparent",
                  }}
                  aria-label={`Ampliar foto do buraco ${h.hole_number}`}
                >
                  <img
                    src={mediaUrl(h.image_path)}
                    alt={`Buraco ${h.hole_number}`}
                    style={{ width: "100%", height: 120, objectFit: "cover", display: "block" }}
                  />
                </button>
              ) : (
                <div style={{
                  height: 120,
                  borderRadius: 10,
                  border: `1px dashed ${theme.cardLight}`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: theme.textMuted,
                  fontSize: 12,
                }}>
                  Sem foto
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {zoomHole && (
        <div
          onClick={() => setZoomHole(null)}
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(15, 23, 42, 0.92)",
            backdropFilter: "blur(6px)",
            WebkitBackdropFilter: "blur(6px)",
            zIndex: 10000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 20,
          }}
        >
          <button
            type="button"
            onClick={() => setZoomHole(null)}
            aria-label="Fechar"
            style={{
              position: "absolute",
              top: 16,
              right: 16,
              background: theme.card,
              border: `1px solid ${theme.cardLight}`,
              color: theme.textMain,
              width: 40,
              height: 40,
              borderRadius: "50%",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
            }}
          >
            <LuX size={22} />
          </button>
          <img
            src={mediaUrl(zoomHole.image_path)}
            alt={`Buraco ${zoomHole.hole_number}`}
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: "100%",
              maxHeight: "100%",
              borderRadius: 12,
              boxShadow: "0 12px 40px rgba(0,0,0,0.6)",
              objectFit: "contain",
            }}
          />
        </div>
      )}
    </div>
  );
}

const backBtnStyleT = (theme) => ({
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  backgroundColor: theme.card,
  color: theme.textMain,
  border: `1px solid ${theme.cardLight}`,
  padding: "8px 12px",
  minHeight: 44,
  borderRadius: 10,
  cursor: "pointer",
  fontSize: 14,
});
