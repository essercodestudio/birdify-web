// frontend/src/pages/PlayerRankings.js
// Aba RANKINGS — "modo A" (Onda 2, 2026-11-24).
//   1. Treino do dia: atalho pro ranking de hoje (/training-leaderboard), que
//      mantém a grade Ida/Volta colorida ao tocar no nome (pedido do usuário).
//   2. Circuitos e ligas do clube (GET /api/circuits/public, tenant req.club.id);
//      cada card abre /ranking/:id (CircuitRankingPublic).
import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../services/api";
import { useBirdifyTheme } from "../hooks/useBirdifyTheme";
import { LuMedal, LuChevronRight, LuTrophy, LuFlag } from "react-icons/lu";

export default function PlayerRankings() {
  const navigate = useNavigate();
  const theme = useBirdifyTheme();

  const [circuits, setCircuits] = useState(null); // null = carregando
  const [err, setErr] = useState("");

  useEffect(() => {
    let cancelled = false;
    api.get("/circuits/public")
      .then((r) => { if (!cancelled) setCircuits(Array.isArray(r.data) ? r.data : []); })
      .catch((e) => {
        if (cancelled) return;
        setErr(e.response?.data?.error || "Não foi possível carregar os circuitos.");
        setCircuits([]);
      });
    return () => { cancelled = true; };
  }, []);

  const rowBtn = {
    display: "flex", alignItems: "center", gap: 14, width: "100%", padding: "14px 16px", minHeight: 64,
    backgroundColor: "transparent", border: "none", color: theme.textMain, cursor: "pointer", textAlign: "left", fontFamily: "inherit",
  };
  const iconBox = {
    width: 40, height: 40, borderRadius: 12, backgroundColor: theme.border,
    display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
  };
  const empty = {
    textAlign: "center", padding: 28, color: theme.textMuted, backgroundColor: theme.card,
    border: `1px dashed ${theme.border}`, borderRadius: 16, fontSize: 14,
  };
  const sectionTitle = { margin: "0 0 0 4px", fontSize: 12, fontWeight: 600, color: theme.textMuted, textTransform: "uppercase", letterSpacing: 0.6 };

  const renderCircuitos = () => {
    if (circuits === null) return <div style={empty}>Carregando circuitos…</div>;
    if (err) return <div style={{ ...empty, color: theme.danger, borderColor: theme.danger }}>{err}</div>;
    if (circuits.length === 0) {
      return (
        <div style={empty}>
          <LuTrophy size={26} color={theme.textMuted} style={{ marginBottom: 8 }} aria-hidden />
          <div style={{ fontSize: 15, color: theme.textMain, fontWeight: 600, marginBottom: 4 }}>Nenhum circuito ativo</div>
          <div style={{ fontSize: 13 }}>Quando o clube abrir um circuito, o ranking aparece aqui.</div>
        </div>
      );
    }
    return (
      <div style={{ backgroundColor: theme.card, borderRadius: 16, overflow: "hidden" }}>
        {circuits.map((c, i) => {
          const meta = [
            c.total_stages != null ? `${c.total_stages} etapa${c.total_stages === 1 ? "" : "s"}` : null,
            c.num_discards > 0 ? `${c.num_discards} descarte${c.num_discards === 1 ? "" : "s"}` : null,
          ].filter(Boolean).join(" · ");
          return (
            <button
              key={c.id}
              onClick={() => navigate(`/ranking/${c.id}`)}
              aria-label={`Abrir ranking do circuito ${c.name}`}
              style={{ ...rowBtn, borderTop: i ? `1px solid ${theme.border}` : "none" }}
            >
              <span style={iconBox}><LuMedal size={20} color={theme.accent} aria-hidden /></span>
              <span style={{ display: "flex", flexDirection: "column", gap: 2, flexGrow: 1, minWidth: 0 }}>
                <span style={{ fontSize: 15, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.name}</span>
                <span style={{ fontSize: 12, color: theme.textMuted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {meta || c.description || "Ranking por etapas"}
                </span>
              </span>
              <LuChevronRight size={18} color={theme.textMuted} aria-hidden />
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div style={{ backgroundColor: theme.bg, minHeight: "100vh", color: theme.textMain, fontFamily: theme.font }}>
      <div style={{ maxWidth: 560, margin: "0 auto", padding: "20px 20px 32px", display: "flex", flexDirection: "column", gap: 18, boxSizing: "border-box" }}>
        <header style={{ paddingTop: 8, display: "flex", flexDirection: "column", gap: 4 }}>
          <h1 style={{ margin: 0, fontSize: 26, fontWeight: 700, letterSpacing: -0.4 }}>Rankings</h1>
          <span style={{ fontSize: 13, color: theme.textMuted }}>Treino do dia e circuitos do seu clube</span>
        </header>

        <section aria-label="Treino do dia" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <h2 style={sectionTitle}>Treino do dia</h2>
          <button
            onClick={() => navigate("/training-leaderboard")}
            style={{ ...rowBtn, backgroundColor: theme.card, border: `1px solid ${theme.border}`, borderRadius: 16 }}
          >
            <span style={iconBox}><LuFlag size={20} color={theme.accent} aria-hidden /></span>
            <span style={{ display: "flex", flexDirection: "column", gap: 2, flexGrow: 1 }}>
              <span style={{ fontSize: 15, fontWeight: 600 }}>Ranking de hoje</span>
              <span style={{ fontSize: 12, color: theme.textMuted }}>Ao vivo · toque no nome para ver os buracos</span>
            </span>
            <LuChevronRight size={18} color={theme.textMuted} aria-hidden />
          </button>
        </section>

        <section aria-label="Circuitos e ligas" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <h2 style={sectionTitle}>Circuitos e ligas</h2>
          {renderCircuitos()}
        </section>
      </div>
    </div>
  );
}
