// frontend/src/pages/MyPerformance.js
// Meu desempenho — análise completa no "modo A" (Onda 4, 2026-11-24).
// Só partidas confirmadas (treinos finalizados + torneios concluídos).
// Seções: resumo, evolução, resultados por buraco, média por par + dica,
// ida x volta, treino x torneio, melhores e piores buracos.
// Consome GET /api/players/me/performance?period=...
import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import api from "../services/api";
import { getUser } from "../services/authStorage";
import { useBirdifyTheme } from "../hooks/useBirdifyTheme";
import { LuChevronLeft, LuChevronRight } from "react-icons/lu";

const TZ = "America/Sao_Paulo";
const PERIODS = [
  { value: "last20", label: "Últ. 20" },
  { value: "month", label: "Mês" },
  { value: "season", label: "Temporada" },
  { value: "all", label: "Todas" },
];

const num = (n) => (n == null ? "–" : String(n).replace(".", ","));
const signed = (n) => (n == null ? "–" : n === 0 ? "E" : (n > 0 ? "+" : "") + String(n).replace(".", ","));
const dataCurta = (iso) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: TZ }) : "");
const corSaldo = (n) => (n == null ? "#94a3b8" : n < 0 ? "#4ade80" : n > 0 ? "#ef4444" : "#cbd5e1");

const RESULTADOS = [
  { key: "eagle_plus", label: "Eagle+", color: "#eab308" },
  { key: "birdie", label: "Birdie", color: "#4ade80" },
  { key: "par", label: "Par", color: "#cbd5e1" },
  { key: "bogey", label: "Bogey", color: "#ef4444" },
  { key: "double_plus", label: "Duplo+", color: "#f87171", bar: "#991b1b" },
];

export default function MyPerformance() {
  const navigate = useNavigate();
  const theme = useBirdifyTheme();

  const [period, setPeriod] = useState("last20");
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!getUser()) { navigate("/login", { replace: true }); return; }
    let cancel = false;
    setData(null);
    setError(null);
    api.get(`/players/me/performance?period=${period}`)
      .then((r) => { if (!cancel) setData(r.data); })
      .catch(() => { if (!cancel) setError("Não foi possível carregar seu desempenho."); });
    return () => { cancel = true; };
  }, [period, navigate]);

  const card = { backgroundColor: theme.card, borderRadius: 16, padding: 16, display: "flex", flexDirection: "column", gap: 12 };
  const tile = { backgroundColor: theme.card, borderRadius: 14, padding: 14, display: "flex", flexDirection: "column", gap: 4 };
  const h2 = { margin: 0, fontSize: 15, fontWeight: 600 };
  const muted = { fontSize: 12, color: theme.textMuted };

  const renderBody = () => {
    if (error) return <div style={{ ...card, color: theme.danger }}>{error}</div>;
    if (!data) return <div style={{ ...card, color: theme.textMuted, fontSize: 14 }}>Carregando seu desempenho…</div>;
    const s = data.summary || {};
    if (!s.rounds) {
      return (
        <div style={{ ...card, alignItems: "center", textAlign: "center", padding: 28 }}>
          <span style={{ fontSize: 15, fontWeight: 600 }}>Nenhuma partida confirmada neste período</span>
          <span style={{ fontSize: 13, color: theme.textMuted }}>Jogue um treino do dia ou um torneio e a sua análise aparece aqui.</span>
        </div>
      );
    }

    const trend = data.trend?.rounds || [];
    const maxAbs = Math.max(4, ...trend.map((r) => Math.abs(r.to_par)));
    const dist = data.distribution || { pct: {}, counts: {} };
    const fb = data.front_back || {};
    const bk = data.by_kind || {};

    return (
      <>
        {/* Resumo */}
        <section aria-label="Resumo" style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
          <div style={tile}>
            <span style={muted}>Rodadas</span>
            <span style={{ fontSize: 26, fontWeight: 800 }}>{s.rounds}</span>
            <span style={muted}>{s.trainings} treino{s.trainings === 1 ? "" : "s"} · {s.tournaments} torneio{s.tournaments === 1 ? "" : "s"}</span>
          </div>
          <div style={tile}>
            <span style={muted}>Média de tacadas</span>
            <span style={{ fontSize: 26, fontWeight: 800 }}>{num(s.avg_gross)}</span>
            <span style={muted}>{s.full_rounds ? `${s.full_rounds} rodada${s.full_rounds === 1 ? "" : "s"} de 18 buracos` : "sem rodada completa"}</span>
          </div>
          <div style={tile}>
            <span style={muted}>Melhor rodada</span>
            <span style={{ fontSize: 26, fontWeight: 800, color: s.best ? corSaldo(s.best.to_par) : theme.textMuted }}>{s.best ? s.best.gross : "–"}</span>
            <span style={muted}>{s.best ? `${signed(s.best.to_par)} · ${s.best.kind === "tournament" ? "torneio" : "treino"} de ${dataCurta(s.best.played_at)}` : "–"}</span>
          </div>
          <div style={tile}>
            <span style={muted}>Birdies</span>
            <span style={{ fontSize: 26, fontWeight: 800 }}>{s.birdies}</span>
            <span style={muted}>{num(s.birdies_per_round)} por rodada</span>
          </div>
        </section>

        {/* Evolução */}
        {trend.length >= 2 && (
          <section aria-label="Evolução" style={card}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
              <h2 style={h2}>Evolução</h2>
              <span style={muted}>saldo vs par por rodada</span>
            </div>
            <div role="img" aria-label={`Saldo das últimas ${trend.length} rodadas: ${trend.map((r) => signed(r.to_par)).join(", ")}`} style={{ height: 140, display: "flex", gap: 6, justifyContent: "center", position: "relative", borderTop: `1px dashed ${theme.border}`, borderBottom: `1px dashed ${theme.border}` }}>
              <span style={{ position: "absolute", left: 0, right: 0, top: "50%", borderTop: "1px solid #475569" }} />
              {trend.map((r, i) => {
                const h = Math.max(4, Math.round((Math.abs(r.to_par) / maxAbs) * 64));
                return (
                  <span key={i} title={`${dataCurta(r.played_at)} · ${r.gross} (${signed(r.to_par)})`} style={{ flex: 1, maxWidth: 36, position: "relative" }}>
                    <span style={{ position: "absolute", left: 2, right: 2, borderRadius: 3, height: h, backgroundColor: corSaldo(r.to_par), ...(r.to_par >= 0 ? { bottom: 70 } : { top: 70 }) }} />
                  </span>
                );
              })}
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: theme.textMuted }}>
              <span>{dataCurta(trend[0].played_at)}</span><span>barra para cima = acima do par</span><span>{dataCurta(trend[trend.length - 1].played_at)}</span>
            </div>
            {data.trend.delta_last5 != null && (
              <span style={{ fontSize: 13, color: "#cbd5e1" }}>
                Nas últimas 5 rodadas você ficou em média{" "}
                <strong style={{ color: corSaldo(data.trend.delta_last5) }}>
                  {data.trend.delta_last5 === 0 ? "igual" : `${num(Math.abs(data.trend.delta_last5))} tacada${Math.abs(data.trend.delta_last5) === 1 ? "" : "s"} ${data.trend.delta_last5 < 0 ? "melhor" : "pior"}`}
                </strong>{" "}
                que nas 5 anteriores.
              </span>
            )}
          </section>
        )}

        {/* Resultados por buraco */}
        <section aria-label="Resultados por buraco" style={card}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <h2 style={h2}>Seus resultados por buraco</h2>
            <span style={muted}>{dist.total_holes} buracos</span>
          </div>
          <div style={{ display: "flex", height: 14, borderRadius: 7, overflow: "hidden", gap: 2 }} aria-hidden>
            {RESULTADOS.map((r) => (dist.counts[r.key] ? <span key={r.key} style={{ flex: dist.counts[r.key], backgroundColor: r.bar || r.color }} /> : null))}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(5, minmax(0, 1fr))", gap: 4 }}>
            {RESULTADOS.map((r) => (
              <span key={r.key} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <span style={{ fontSize: 15, fontWeight: 700, color: r.color }}>{dist.pct[r.key]}%</span>
                <span style={{ fontSize: 10, color: theme.textMuted }}>{r.label}</span>
              </span>
            ))}
          </div>
        </section>

        {/* Média por par */}
        <section aria-label="Média acima do par" style={card}>
          <h2 style={h2}>Média acima do par</h2>
          {(data.by_par || []).map((b) => (
            <div key={b.par} style={{ display: "grid", gridTemplateColumns: "52px 1fr 48px", gap: 10, alignItems: "center" }}>
              <span style={{ fontSize: 13, color: "#cbd5e1" }}>Par {b.par}</span>
              <span style={{ height: 10, borderRadius: 5, backgroundColor: theme.border, overflow: "hidden" }}>
                {b.holes_count > 0 && <span style={{ display: "block", height: 10, borderRadius: 5, width: `${Math.min(100, Math.max(6, Math.abs(b.avg_diff) * 120))}%`, backgroundColor: b.avg_diff > 0 ? "#ef4444" : "#4ade80" }} />}
              </span>
              <span style={{ fontSize: 13, fontWeight: 700, textAlign: "right" }}>{b.holes_count ? signed(Number(b.avg_diff.toFixed(1))) : "–"}</span>
            </div>
          ))}
          {data.insight && (
            <span style={{ fontSize: 13, color: "#cbd5e1", backgroundColor: theme.bg, borderRadius: 10, padding: "10px 12px", lineHeight: 1.5 }}>{data.insight.message}</span>
          )}
        </section>

        {/* Comparações */}
        <section aria-label="Comparações" style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
          <div style={{ ...tile, gap: 10 }}>
            <span style={{ fontSize: 13, fontWeight: 600 }}>Ida x Volta</span>
            <span style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}><span style={{ color: theme.textMuted }}>Ida (1-9)</span><span style={{ fontWeight: 700, color: corSaldo(fb.front?.per_nine) }}>{signed(fb.front?.per_nine)}</span></span>
            <span style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}><span style={{ color: theme.textMuted }}>Volta (10-18)</span><span style={{ fontWeight: 700, color: corSaldo(fb.back?.per_nine) }}>{signed(fb.back?.per_nine)}</span></span>
            <span style={{ fontSize: 11, color: theme.textMuted }}>
              {fb.front?.per_nine != null && fb.back?.per_nine != null && fb.front.per_nine !== fb.back.per_nine
                ? `Você perde mais na ${fb.back.per_nine > fb.front.per_nine ? "volta" : "ida"}.`
                : "Saldo médio por 9 buracos."}
            </span>
          </div>
          <div style={{ ...tile, gap: 10 }}>
            <span style={{ fontSize: 13, fontWeight: 600 }}>Treino x Torneio</span>
            <span style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}><span style={{ color: theme.textMuted }}>Treino</span><span style={{ fontWeight: 700, color: corSaldo(bk.training?.avg_to_par) }}>{signed(bk.training?.avg_to_par)}</span></span>
            <span style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}><span style={{ color: theme.textMuted }}>Torneio</span><span style={{ fontWeight: 700, color: corSaldo(bk.tournament?.avg_to_par) }}>{signed(bk.tournament?.avg_to_par)}</span></span>
            <span style={{ fontSize: 11, color: theme.textMuted }}>Saldo médio por rodada completa.</span>
          </div>
        </section>

        {/* Melhores e piores buracos */}
        {(data.best_holes?.length > 0 || data.hardest_holes?.length > 0) && (
          <section aria-label="Seus buracos" style={{ ...card, gap: 10 }}>
            <h2 style={h2}>Seus buracos</h2>
            {[
              { titulo: "Onde você vai bem", cor: "#4ade80", fundo: "rgba(74,222,128,0.15)", lista: data.best_holes || [] },
              { titulo: "Onde treinar", cor: "#ef4444", fundo: "rgba(239,68,68,0.15)", lista: data.hardest_holes || [] },
            ].filter((g) => g.lista.length > 0).map((g, gi) => (
              <div key={g.titulo} style={{ display: "flex", flexDirection: "column", gap: 4, ...(gi ? { borderTop: `1px solid ${theme.border}`, paddingTop: 8 } : {}) }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: g.cor, textTransform: "uppercase", letterSpacing: 0.6 }}>{g.titulo}</span>
                {g.lista.map((h) => (
                  <div key={`${h.course_name}-${h.hole_number}`} style={{ display: "flex", alignItems: "center", gap: 12, padding: "6px 0" }}>
                    <span style={{ width: 40, height: 40, borderRadius: 10, backgroundColor: g.fundo, color: g.cor, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 800, flexShrink: 0 }}>B{h.hole_number}</span>
                    <span style={{ display: "flex", flexDirection: "column", gap: 2, flexGrow: 1, minWidth: 0 }}>
                      <span style={{ fontSize: 14, fontWeight: 600 }}>{h.course_name}</span>
                      <span style={muted}>Par {h.par} · jogado {h.rounds} vezes</span>
                    </span>
                    <span style={{ fontSize: 14, fontWeight: 800, color: g.cor }}>{signed(Number(h.avg_diff.toFixed(1)))}</span>
                  </div>
                ))}
              </div>
            ))}
            <span style={muted}>Média de tacadas acima do par em buracos jogados pelo menos 3 vezes.</span>
          </section>
        )}

        {data.min_rounds_notice && (
          <span style={{ fontSize: 12, color: theme.textMuted, textAlign: "center" }}>
            Com menos de 10 rodadas a análise ainda varia bastante. Continue jogando.
          </span>
        )}

        <button
          onClick={() => navigate("/player-history")}
          style={{ backgroundColor: theme.card, border: "none", borderRadius: 16, padding: "0 16px", minHeight: 56, display: "flex", alignItems: "center", justifyContent: "space-between", fontFamily: "inherit", fontSize: 15, fontWeight: 600, color: theme.textMain, cursor: "pointer" }}
        >
          Ver todas as partidas <LuChevronRight size={18} color="#64748b" aria-hidden />
        </button>
      </>
    );
  };

  return (
    <div style={{ backgroundColor: theme.bg, minHeight: "100vh", color: theme.textMain, fontFamily: theme.font }}>
      <div style={{ maxWidth: 560, margin: "0 auto", padding: "20px 16px 32px", display: "flex", flexDirection: "column", gap: 16, boxSizing: "border-box" }}>
        <header style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <button
            onClick={() => navigate("/mais")}
            aria-label="Voltar"
            style={{ width: 44, height: 44, borderRadius: 22, border: "none", backgroundColor: theme.card, color: theme.textMain, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}
          >
            <LuChevronLeft size={22} />
          </button>
          <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <span style={{ fontSize: 20, fontWeight: 700 }}>Meu desempenho</span>
            <span style={muted}>Só partidas confirmadas</span>
          </span>
        </header>

        <div role="tablist" aria-label="Período" style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", backgroundColor: theme.card, borderRadius: 12, padding: 4, gap: 4 }}>
          {PERIODS.map((p) => {
            const sel = period === p.value;
            return (
              <button
                key={p.value}
                role="tab"
                aria-selected={sel}
                onClick={() => setPeriod(p.value)}
                style={{ height: 40, border: "none", borderRadius: 9, fontFamily: "inherit", fontSize: 12, cursor: "pointer", backgroundColor: sel ? theme.border : "transparent", color: sel ? "#f8fafc" : theme.textMuted, fontWeight: sel ? 700 : 500 }}
              >
                {p.label}
              </button>
            );
          })}
        </div>

        {renderBody()}
      </div>
    </div>
  );
}
