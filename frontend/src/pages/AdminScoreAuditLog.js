// frontend/src/pages/AdminScoreAuditLog.js
// Histórico de todas as edições feitas via /admin/ajustar-scores.
// Duas abas: Torneios e Treinos. Cada aba tem seu próprio filtro por evento
// (o eventId de uma não bagunça o da outra ao trocar), e sua própria lista.
// Sem "Todos" — se precisar comparar contextos, olha as duas abas.
// Objetivo: transparência — sem tela de histórico o audit fica invisível ao
// gestor, o que anula parte do propósito de ter auditado.
import React, { useEffect, useMemo, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import api from "../services/api";
import { getUser } from "../services/authStorage";
import { useBirdifyTheme } from "../hooks/useBirdifyTheme";
import AdminNavMenu from "../components/AdminNavMenu";
import { LuPencilLine, LuTrophy, LuFlag } from "react-icons/lu";

const TABS = [
  { id: "tournament", label: "Torneios", icon: LuTrophy },
  { id: "training",   label: "Treinos",  icon: LuFlag },
];

const actionLabel = (theme) => ({
  insert: { text: "Inseriu",  color: theme.successText },
  update: { text: "Alterou",  color: theme.goldText },
  delete: { text: "Apagou",   color: theme.dangerText },
});

const fmtDateTime = (raw) => {
  if (!raw) return "";
  try { return new Date(raw).toLocaleString("pt-BR"); }
  catch { return String(raw); }
};

const fmtScore = (v) => (v === null || v === undefined ? "—" : v);

export default function AdminScoreAuditLog() {
  const navigate = useNavigate();
  const theme = useBirdifyTheme();

  const [tab, setTab] = useState("tournament");
  // eventIds separados por aba — trocar de aba preserva o filtro escolhido lá.
  const [eventIdTournament, setEventIdTournament] = useState("");
  const [eventIdTraining, setEventIdTraining] = useState("");
  const [tournaments, setTournaments] = useState([]);
  const [trainings, setTrainings] = useState([]);
  // Cache por aba — evita refetch e a lista da aba oculta permanece disponível.
  const [auditsByTab, setAuditsByTab] = useState({ tournament: [], training: [] });
  const [loading, setLoading] = useState(false);
  // Onda 5: decisões do admin sobre confirmação de treino (validar/remover).
  const [decisoes, setDecisoes] = useState([]);

  useEffect(() => {
    const u = getUser();
    if (!u) { navigate("/login"); return; }
    if (u.role !== "ADMIN") { navigate("/"); return; }
  }, [navigate]);

  useEffect(() => {
    api.get("/admin/scores/tournaments").then(r => setTournaments(r.data || [])).catch(() => {});
    api.get("/admin/scores/trainings").then(r => setTrainings(r.data || [])).catch(() => {});
    api.get("/admin/trainings/confirmations/history").then(r => setDecisoes(Array.isArray(r.data) ? r.data : [])).catch(() => {});
  }, []);

  const eventId = tab === "tournament" ? eventIdTournament : eventIdTraining;
  const setEventId = tab === "tournament" ? setEventIdTournament : setEventIdTraining;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = { context: tab };
      if (eventId) params.event_id = eventId;
      const r = await api.get("/admin/scores/audit", { params });
      setAuditsByTab(prev => ({ ...prev, [tab]: r.data || [] }));
    } catch (e) {
      console.error(e);
      setAuditsByTab(prev => ({ ...prev, [tab]: [] }));
    } finally {
      setLoading(false);
    }
  }, [tab, eventId]);

  useEffect(() => { load(); }, [load]);

  const eventOptions = tab === "tournament" ? tournaments : trainings;
  const audits = auditsByTab[tab] || [];

  const clearFilter = () => setEventId("");

  const totalCount = useMemo(() => audits.length, [audits]);

  return (
    <div style={{ backgroundColor: theme.bg, minHeight: "100vh", color: theme.textMain, padding: 20 }}>
      <div style={{ maxWidth: 1400, margin: "0 auto" }}>
        <AdminNavMenu />

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12, marginBottom: 20 }}>
          <div>
            <h1 style={{ fontSize: 28, fontWeight: 700, margin: 0, letterSpacing: -0.4 }}>
              Histórico de ajustes
            </h1>
            <p style={{ color: theme.textMuted, fontSize: 13, marginTop: 4 }}>
              Todas as alterações manuais feitas pelo painel admin — quem, quando, o que mudou e por quê.
            </p>
          </div>
          <button
            onClick={() => navigate("/admin/ajustar-scores")}
            style={{ padding: "10px 16px", backgroundColor: "transparent", color: theme.textMain, border: `1px solid ${theme.border}`, borderRadius: 8, fontWeight: 600, cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}
          >
            <LuPencilLine size={16} />
            Voltar ao editor
          </button>
        </div>

        {/* Abas */}
        <div role="tablist" style={{ display: "flex", gap: 8, marginBottom: 16, borderBottom: `1px solid ${theme.border}` }}>
          {TABS.map(t => {
            const Icon = t.icon;
            const active = t.id === tab;
            return (
              <button
                key={t.id}
                role="tab"
                aria-selected={active}
                onClick={() => setTab(t.id)}
                style={{
                  padding: "10px 16px",
                  backgroundColor: "transparent",
                  color: active ? theme.accent : theme.textMuted,
                  border: "none",
                  borderBottom: `2px solid ${active ? theme.accent : "transparent"}`,
                  fontWeight: 700,
                  fontSize: 14,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <Icon size={16} />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Decisões de confirmação do treino (só na aba Treinos) */}
        {tab === "training" && decisoes.length > 0 && (
          <section aria-label="Decisões de confirmação" style={{ backgroundColor: theme.card, borderRadius: 12, padding: 16, marginBottom: 16, display: "flex", flexDirection: "column", gap: 4 }}>
            <h2 style={{ margin: "0 0 8px", fontSize: 15, fontWeight: 600 }}>Decisões sobre confirmação de partida</h2>
            {decisoes.map((d, i) => (
              <div key={`${d.group_id}-${d.user_id}`} style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "baseline", justifyContent: "space-between", padding: "10px 0", borderTop: i ? `1px solid ${theme.cardLight}` : "none", fontSize: 13 }}>
                <span style={{ color: theme.textMain }}>
                  <strong>{d.admin_name || "Admin"}</strong> {d.decisao === "validou" ? "validou" : "removeu"} a partida de <strong>{d.user_name}</strong>
                  <span style={{ color: theme.textMuted }}> · treino {d.access_code} de {new Date(d.played_at).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} · motivo: {d.motivo === "recusou" ? "jogador disse que não jogou" : "prazo de 48h vencido"}</span>
                </span>
                <span style={{ color: theme.textMuted, whiteSpace: "nowrap" }}>{new Date(d.admin_resolved_at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</span>
              </div>
            ))}
          </section>
        )}

        {/* Filtro por evento (contextual da aba) */}
        <div style={{ backgroundColor: theme.card, padding: 16, borderRadius: 12, marginBottom: 16, display: "grid", gridTemplateColumns: "1fr auto", gap: 12, alignItems: "end" }}>
          <div>
            <label style={{ display: "block", color: theme.textMuted, fontSize: 12, fontWeight: 700, textTransform: "uppercase", marginBottom: 6 }}>
              {tab === "tournament" ? "Torneio (opcional)" : "Treino (opcional)"}
            </label>
            <select
              value={eventId}
              onChange={(e) => setEventId(e.target.value)}
              style={{ padding: 10, borderRadius: 8, border: `1px solid ${theme.cardLight}`, backgroundColor: theme.bg, color: theme.textMain, width: "100%", boxSizing: "border-box" }}
            >
              <option value="">Todos {tab === "tournament" ? "os torneios" : "os treinos"} do clube</option>
              {eventOptions.map(ev => (
                <option key={ev.id} value={ev.id}>
                  {tab === "tournament"
                    ? `${ev.name} — ${(ev.start_date || "").slice(0, 10)}`
                    : `${ev.group_name} — ${(ev.created_at || "").slice(0, 10)} · ${ev.status}`}
                </option>
              ))}
            </select>
          </div>
          <button
            onClick={clearFilter}
            disabled={!eventId}
            style={{ padding: "10px 16px", backgroundColor: theme.cardLight, color: eventId ? theme.textMain : theme.textMuted, border: `1px solid ${theme.border}`, borderRadius: 8, fontWeight: 600, cursor: eventId ? "pointer" : "not-allowed", opacity: eventId ? 1 : 0.6 }}
          >
            Limpar filtro
          </button>
        </div>

        {loading ? (
          <p style={{ textAlign: "center", color: theme.textMuted, padding: 30 }}>Carregando...</p>
        ) : audits.length === 0 ? (
          <p style={{ textAlign: "center", color: theme.textMuted, padding: 30, backgroundColor: theme.card, borderRadius: 12 }}>
            Nenhuma edição de {tab === "tournament" ? "torneio" : "treino"} registrada{eventId ? " nesse evento" : ""}.
          </p>
        ) : (
          <div style={{ backgroundColor: theme.card, borderRadius: 12, overflow: "hidden" }}>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                <thead>
                  <tr style={{ backgroundColor: theme.cardLight, color: theme.textMuted, textTransform: "uppercase", fontSize: 11, letterSpacing: 0.5 }}>
                    <th style={{ padding: "10px 12px", textAlign: "left" }}>Quando</th>
                    <th style={{ padding: "10px 12px", textAlign: "left" }}>{tab === "tournament" ? "Torneio" : "Treino"}</th>
                    <th style={{ padding: "10px 12px", textAlign: "left" }}>Admin</th>
                    <th style={{ padding: "10px 12px", textAlign: "left" }}>Jogador</th>
                    <th style={{ padding: "10px 12px", textAlign: "center" }}>Buraco</th>
                    <th style={{ padding: "10px 12px", textAlign: "center" }}>Ação</th>
                    <th style={{ padding: "10px 12px", textAlign: "center" }}>Anterior → Novo</th>
                    <th style={{ padding: "10px 12px", textAlign: "left" }}>Motivo</th>
                  </tr>
                </thead>
                <tbody>
                  {audits.map((a) => {
                    const act = actionLabel(theme)[a.action] || { text: a.action, color: theme.textMuted };
                    const eventName = a.context === "tournament" ? a.tournament_name : a.training_group_name;
                    const eventFallbackId = a.tournament_id || a.training_group_id;
                    return (
                      <tr key={a.id} style={{ borderTop: `1px solid ${theme.cardLight}` }}>
                        <td style={{ padding: "10px 12px", whiteSpace: "nowrap", color: theme.textMuted, fontSize: 12 }}>
                          {fmtDateTime(a.created_at)}
                        </td>
                        <td style={{ padding: "10px 12px" }}>{eventName || `#${eventFallbackId}`}</td>
                        <td style={{ padding: "10px 12px" }}>{a.admin_name}</td>
                        <td style={{ padding: "10px 12px" }}>{a.target_name}</td>
                        <td style={{ padding: "10px 12px", textAlign: "center", fontWeight: 700 }}>{a.hole_number}</td>
                        <td style={{ padding: "10px 12px", textAlign: "center" }}>
                          <span style={{ padding: "3px 10px", borderRadius: 20, backgroundColor: `${act.color}22`, color: act.color, fontWeight: 700, fontSize: 11 }}>
                            {act.text}
                          </span>
                        </td>
                        <td style={{ padding: "10px 12px", textAlign: "center", fontWeight: 700, fontFamily: "monospace" }}>
                          <span style={{ color: theme.textMuted }}>{fmtScore(a.previous_strokes)}</span>
                          <span style={{ margin: "0 8px", color: theme.textMuted }}>→</span>
                          <span style={{ color: a.new_strokes === null ? theme.danger : theme.textMain }}>
                            {fmtScore(a.new_strokes)}
                          </span>
                        </td>
                        <td style={{ padding: "10px 12px", maxWidth: 360, color: theme.textMain, fontSize: 12 }}>
                          {a.reason}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div style={{ padding: 12, borderTop: `1px solid ${theme.cardLight}`, fontSize: 11, color: theme.textMuted, textAlign: "center" }}>
              {totalCount} registro(s) — ordenados do mais recente pro mais antigo.
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
