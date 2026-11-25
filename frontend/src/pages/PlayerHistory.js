// frontend/src/pages/PlayerHistory.js
// Histórico de partidas — "modo A" (Onda 4, 2026-11-24).
// Abas Treinos / Torneios; cada partida mostra total e saldo e, ao tocar,
// abre a grade Ida/Volta colorida (HoleGrid — mesmo desenho do ranking).
// Torneio com várias rodadas mostra uma grade por rodada.
// Só partidas confirmadas (treino) e torneios concluídos.
import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../services/api";
import { getUser } from "../services/authStorage";
import { useBirdifyTheme } from "../hooks/useBirdifyTheme";
import HoleGrid from "../components/HoleGrid";
import { LuChevronLeft, LuChevronDown } from "react-icons/lu";

const TABS = [
  { id: "treinos", label: "Treinos" },
  { id: "torneios", label: "Torneios" },
];

function badgeStyle(diff) {
  const base = { minWidth: 40, textAlign: "center", padding: "4px 6px", borderRadius: 6, fontSize: 13, fontWeight: 800, flexShrink: 0 };
  if (diff < 0) return { ...base, background: "rgba(74,222,128,0.15)", color: "#4ade80" };
  if (diff > 0) return { ...base, background: "rgba(239,68,68,0.15)", color: "#ef4444" };
  return { ...base, background: "rgba(148,163,184,0.10)", color: "#cbd5e1" };
}
const fmtDiff = (d) => (d === 0 ? "E" : d > 0 ? `+${d}` : `${d}`);

export default function PlayerHistory() {
  const navigate = useNavigate();
  const theme = useBirdifyTheme();
  const [user] = useState(() => getUser());

  const [tab, setTab] = useState("treinos");
  const [trainings, setTrainings] = useState([]);
  const [tournaments, setTournaments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [openKey, setOpenKey] = useState(null);
  const [cards, setCards] = useState({});

  useEffect(() => {
    if (!user?.id) { navigate("/login", { replace: true }); return; }
    api.get(`/training/history/${user.id}`)
      .then((res) => {
        setTrainings(res.data.trainings || []);
        setTournaments(res.data.tournaments || []);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [user, navigate]);

  const toggle = async (key, url) => {
    if (openKey === key) { setOpenKey(null); return; }
    setOpenKey(key);
    if (cards[key]) return;
    try {
      const res = await api.get(url);
      setCards((c) => ({ ...c, [key]: Array.isArray(res.data) ? res.data : [] }));
    } catch {
      setCards((c) => ({ ...c, [key]: "ERRO" }));
    }
  };

  const renderGrid = (key) => {
    const data = cards[key];
    if (!data) return <div style={{ fontSize: 13, color: theme.textMuted, padding: 8 }}>Carregando buracos…</div>;
    if (data === "ERRO") return <div style={{ fontSize: 13, color: theme.danger, padding: 8 }}>Não foi possível carregar os buracos.</div>;
    if (data.length === 0) return <div style={{ fontSize: 13, color: theme.textMuted, padding: 8 }}>Sem buracos registrados.</div>;
    const rodadas = [...new Set(data.map((h) => Number(h.round_number) || 1))].sort((a, b) => a - b);
    return rodadas.map((rn) => (
      <div key={rn} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {rodadas.length > 1 && <span style={{ fontSize: 12, fontWeight: 600, color: theme.textMuted }}>Rodada {rn}</span>}
        <HoleGrid holes={data.filter((h) => (Number(h.round_number) || 1) === rn)} />
      </div>
    ));
  };

  const lista = tab === "treinos"
    ? trainings.map((t) => ({
        key: `t_${t.id}`,
        url: `/training/scorecard/${t.id}/${user?.id}`,
        titulo: "Treino do dia",
        info: [t.date, t.course_name, `${t.holes_played} buracos`].filter(Boolean).join(" · "),
        total: Number(t.total_strokes),
        diff: Number(t.score_to_par),
        temBuracos: Number(t.holes_played) > 0,
      }))
    : tournaments.map((t) => ({
        key: `c_${t.id}`,
        url: `/leaderboard/details/${t.id}/${user?.id}`,
        titulo: t.name,
        info: [t.date, t.course_name, Number(t.total_rounds) > 1 ? `${t.total_rounds} rodadas` : null].filter(Boolean).join(" · "),
        total: Number(t.total_strokes),
        diff: Number(t.score_to_par),
        temBuracos: Number(t.holes_played) > 0,
      }));

  return (
    <div style={{ backgroundColor: theme.bg, minHeight: "100vh", color: theme.textMain, fontFamily: theme.font }}>
      <div style={{ maxWidth: 560, margin: "0 auto", padding: "20px 16px 32px", display: "flex", flexDirection: "column", gap: 14, boxSizing: "border-box" }}>
        <header style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <button
            onClick={() => navigate("/mais")}
            aria-label="Voltar"
            style={{ width: 44, height: 44, borderRadius: 22, border: "none", backgroundColor: theme.card, color: theme.textMain, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}
          >
            <LuChevronLeft size={22} />
          </button>
          <span style={{ fontSize: 20, fontWeight: 700 }}>Histórico</span>
        </header>

        <div role="tablist" aria-label="Tipo de partida" style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", backgroundColor: theme.card, borderRadius: 12, padding: 4, gap: 4 }}>
          {TABS.map((t) => {
            const sel = tab === t.id;
            return (
              <button
                key={t.id}
                role="tab"
                aria-selected={sel}
                onClick={() => { setTab(t.id); setOpenKey(null); }}
                style={{ height: 40, border: "none", borderRadius: 9, fontFamily: "inherit", fontSize: 14, cursor: "pointer", backgroundColor: sel ? theme.border : "transparent", color: sel ? "#f8fafc" : theme.textMuted, fontWeight: sel ? 600 : 500 }}
              >
                {t.label} ({t.id === "treinos" ? trainings.length : tournaments.length})
              </button>
            );
          })}
        </div>

        {loading ? (
          <div style={{ backgroundColor: theme.card, borderRadius: 16, padding: 24, textAlign: "center", fontSize: 14, color: theme.textMuted }}>Carregando…</div>
        ) : lista.length === 0 ? (
          <div style={{ backgroundColor: theme.card, border: `1px dashed ${theme.border}`, borderRadius: 16, padding: 28, textAlign: "center", fontSize: 14, color: theme.textMuted }}>
            {tab === "treinos" ? "Nenhum treino confirmado ainda." : "Nenhum torneio concluído ainda."}
          </div>
        ) : (
          lista.map((p) => {
            const aberto = openKey === p.key;
            return (
              <div key={p.key} style={{ backgroundColor: theme.card, borderRadius: 14, overflow: "hidden" }}>
                <button
                  onClick={() => p.temBuracos && toggle(p.key, p.url)}
                  aria-expanded={aberto}
                  disabled={!p.temBuracos}
                  style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", minHeight: 64, border: "none", background: "transparent", fontFamily: "inherit", color: theme.textMain, textAlign: "left", cursor: p.temBuracos ? "pointer" : "default" }}
                >
                  <span style={{ display: "flex", flexDirection: "column", gap: 2, flexGrow: 1, minWidth: 0 }}>
                    <span style={{ fontSize: 15, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.titulo}</span>
                    <span style={{ fontSize: 12, color: theme.textMuted }}>{p.info}</span>
                  </span>
                  {p.temBuracos ? (
                    <>
                      <span style={{ fontSize: 18, fontWeight: 800 }}>{p.total}</span>
                      <span style={badgeStyle(p.diff)}>{fmtDiff(p.diff)}</span>
                      <LuChevronDown size={18} color="#64748b" style={{ transform: aberto ? "rotate(180deg)" : "none", flexShrink: 0 }} aria-hidden />
                    </>
                  ) : (
                    <span style={{ fontSize: 12, color: theme.textMuted }}>sem tacadas</span>
                  )}
                </button>
                {aberto && <div style={{ padding: "0 10px 12px", display: "flex", flexDirection: "column", gap: 10 }}>{renderGrid(p.key)}</div>}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
