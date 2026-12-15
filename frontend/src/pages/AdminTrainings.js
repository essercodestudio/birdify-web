// frontend/src/pages/AdminTrainings.js
// Item 1+2 (2026-08-28 tarde): tela dedicada de "Treino do Dia" no admin,
// separada do Dashboard de torneios. Agrupa treinos por DIA (nao por criador)
// e oferece atalhos: ajustar tacadas do dia + ranking do dia (quando hoje).
import React, { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import api from "../services/api";
import { downloadFile } from "../services/download";
import { getUser } from "../services/authStorage";
import { useBirdifyTheme } from "../hooks/useBirdifyTheme";
import AdminNavMenu from "../components/AdminNavMenu";
import TrainingSettingsCard from "../components/TrainingSettingsCard";
import { LuCalendarDays, LuUsers, LuMapPin, LuPencilLine, LuTrophy, LuFileSpreadsheet, LuTriangleAlert } from "react-icons/lu";

// Formata "YYYY-MM-DD" → "DD/MM/YYYY" (fonte do backend ja normalizada BRT
// via DATE_FORMAT no MySQL).
const fmtBR = (isoDate) => {
  if (!isoDate) return "";
  const [y, m, d] = isoDate.split("-");
  return `${d}/${m}/${y}`;
};

// "Hoje" em BRT — pra decidir se o ranking publico (/ranking/dia) faz sentido
// (a rota mostra APENAS o dia corrente). Historicos ficam sem esse botao ate
// existir rota historica publica.
const todayBRT = () =>
  new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

export default function AdminTrainings() {
  const navigate = useNavigate();
  const theme = useBirdifyTheme();

  const [days, setDays] = useState([]);
  const [loading, setLoading] = useState(true);
  // Treino com confirmação (Onda 3): "não joguei" e prazo de 48h vencido.
  const [alertas, setAlertas] = useState([]);

  useEffect(() => {
    const u = getUser();
    if (!u) { navigate("/login"); return; }
    if (u.role !== "ADMIN") { navigate("/"); return; }
  }, [navigate]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [res, conf] = await Promise.all([
        api.get("/admin/trainings/by-date"),
        api.get("/admin/trainings/confirmations").catch(() => ({ data: [] })),
      ]);
      setDays(res.data || []);
      setAlertas(Array.isArray(conf.data) ? conf.data : []);
    } catch (e) {
      console.error("Erro ao buscar treinos por data:", e);
      setDays([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const resolver = async (a, action) => {
    try {
      await api.post("/admin/trainings/confirmations/resolve", { group_id: a.group_id, user_id: a.user_id, action });
      setAlertas((list) => list.filter((x) => !(x.group_id === a.group_id && x.user_id === a.user_id)));
    } catch (e) {
      alert(e.response?.data?.error || "Não foi possível salvar a decisão.");
    }
  };

  const handleExport = async (date) => {
    try {
      await downloadFile(`/admin/trainings/${date}/export`, `treinos_${date}.xlsx`);
    } catch (e) {
      alert(e.response?.data?.error || "Erro ao exportar. Confira se voce esta logado como admin do clube.");
    }
  };

  const today = todayBRT();

  const styles = {
    container: { backgroundColor: theme.bg, minHeight: "100vh", color: theme.textMain, padding: 20 },
    inner: { maxWidth: 960, margin: "0 auto" },
    header: { marginBottom: 20 },
    title: { fontSize: 24, fontWeight: 800, display: "flex", alignItems: "center", gap: 10, margin: 0 },
    subtitle: { color: theme.textMuted, fontSize: 13, marginTop: 4 },
    card: (isToday) => ({
      backgroundColor: theme.card,
      border: `1px solid ${theme.border}`,
      borderLeft: `6px solid ${isToday ? "#22d3ee" : theme.accent}`,
      borderRadius: 12,
      padding: 18,
      marginBottom: 14,
      display: "flex",
      justifyContent: "space-between",
      alignItems: "flex-start",
      flexWrap: "wrap",
      gap: 14,
    }),
    dateLine: { display: "flex", alignItems: "center", gap: 8, marginBottom: 6 },
    dateText: { fontSize: 18, fontWeight: 800 },
    liveBadge: {
      backgroundColor: "#22d3ee", color: "#000",
      fontSize: 10, fontWeight: 900, padding: "3px 9px",
      borderRadius: 10, letterSpacing: 1, animation: "pulse 1.5s infinite",
    },
    metaRow: { fontSize: 13, color: theme.textMuted, marginTop: 3, display: "flex", alignItems: "center", gap: 6 },
    chipRow: { display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 },
    statusChip: (bg, fg) => ({
      backgroundColor: bg, color: fg,
      fontSize: 10, fontWeight: 800, padding: "3px 8px", borderRadius: 10,
      textTransform: "uppercase", letterSpacing: 0.3,
    }),
    actions: { display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" },
    btn: (bg, fg = "#000") => ({
      padding: "8px 14px",
      borderRadius: 6,
      border: "none",
      backgroundColor: bg,
      color: fg,
      fontSize: 12,
      fontWeight: 800,
      cursor: "pointer",
      display: "inline-flex",
      alignItems: "center",
      gap: 6,
    }),
    empty: {
      textAlign: "center", color: theme.textMuted, padding: 30,
      backgroundColor: theme.card, borderRadius: 12, fontSize: 14,
    },
  };

  return (
    <div style={styles.container}>
      <style>{`@keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.5} }`}</style>
      <div style={styles.inner}>
        <AdminNavMenu />

        <div style={styles.header}>
          <h1 style={{ fontSize: 28, fontWeight: 700, margin: 0, letterSpacing: -0.4 }}>
            Treino do dia
          </h1>
          <p style={styles.subtitle}>
            Treinos do clube agrupados por data (últimos 180 dias).
          </p>
        </div>

        <TrainingSettingsCard />

        {alertas.length > 0 && (
          <section aria-label="Precisa da sua atenção" style={{ backgroundColor: theme.card, border: "1px solid #fbbf24", borderRadius: 14, padding: 18, marginBottom: 20, display: "flex", flexDirection: "column", gap: 4 }}>
            <h2 style={{ margin: "0 0 8px", fontSize: 16, fontWeight: 600, color: theme.textMain, display: "flex", alignItems: "center", gap: 8 }}>
              <LuTriangleAlert size={18} color={theme.goldText} aria-hidden /> Precisa da sua atenção
            </h2>
            {alertas.map((a, i) => {
              const recusou = a.motivo === "recusou";
              const quando = new Date(a.created_at).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
              return (
                <div key={`${a.group_id}-${a.user_id}`} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12, padding: "12px 0", borderTop: i ? `1px solid ${theme.border}` : "none" }}>
                  <span style={{ display: "flex", flexDirection: "column", gap: 2, flex: "1 1 320px", minWidth: 0 }}>
                    <span style={{ fontSize: 14, fontWeight: 600, color: theme.textMain }}>
                      {recusou ? `${a.user_name} disse que não jogou` : `${a.user_name} não confirmou em 48h`}
                    </span>
                    <span style={{ fontSize: 12, color: theme.textMuted }}>
                      Treino de {quando} · código {a.access_code} · registrado por {a.added_by_name || "outro jogador"} · {a.total_strokes} tacadas
                    </span>
                  </span>
                  <span style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button
                      onClick={() => resolver(a, recusou ? "validar" : "remover")}
                      style={{ height: 36, padding: "0 12px", borderRadius: 8, border: `1px solid ${theme.border}`, backgroundColor: "transparent", color: theme.textMain, fontSize: 13, fontWeight: 600, cursor: "pointer" }}
                    >
                      {recusou ? "Manter na partida" : "Descartar"}
                    </button>
                    <button
                      onClick={() => resolver(a, recusou ? "remover" : "validar")}
                      style={{ height: 36, padding: "0 14px", borderRadius: 8, border: "none", backgroundColor: theme.accent, color: theme.accentContrast, fontSize: 13, fontWeight: 700, cursor: "pointer" }}
                    >
                      {recusou ? "Remover jogador" : "Validar partida"}
                    </button>
                  </span>
                </div>
              );
            })}
          </section>
        )}

        {loading && (
          <p style={{ textAlign: "center", color: theme.textMuted, padding: 24 }}>
            Carregando treinos...
          </p>
        )}

        {!loading && days.length === 0 && (
          <div style={styles.empty}>
            Nenhum treino registrado nos últimos 180 dias.
          </div>
        )}

        {!loading && days.map((day) => {
          const isToday = day.date === today;
          const activeCount = day.status.ativo + day.status.aguardando;
          return (
            <div key={day.date} style={styles.card(isToday)}>
              <div style={{ flex: 1, minWidth: 200 }}>
                <div style={styles.dateLine}>
                  <LuCalendarDays size={17} color={theme.gold} />
                  <span style={styles.dateText}>Treino {fmtBR(day.date)}</span>
                  {isToday && activeCount > 0 && <span style={styles.liveBadge}>AO VIVO</span>}
                </div>

                <div style={styles.metaRow}>
                  <LuUsers size={13} />
                  <span>
                    <strong style={{ color: theme.textMain }}>{day.groups_count}</strong> treino(s) ·
                    {" "}<strong style={{ color: theme.textMain }}>{day.players_count}</strong> atleta(s) ·
                    {" "}<strong style={{ color: theme.textMain }}>{day.scores_recorded}</strong> buracos marcados
                  </span>
                </div>

                {day.courses && (
                  <div style={styles.metaRow}>
                    <LuMapPin size={13} />
                    <span>{day.courses}</span>
                  </div>
                )}

                <div style={styles.chipRow}>
                  {day.status.finalizado > 0 && (
                    <span style={styles.statusChip("rgba(34,197,94,0.15)", theme.accent)}>
                      {day.status.finalizado} finalizado
                    </span>
                  )}
                  {day.status.ativo > 0 && (
                    <span style={styles.statusChip("rgba(34,211,238,0.15)", "#22d3ee")}>
                      {day.status.ativo} em andamento
                    </span>
                  )}
                  {day.status.aguardando > 0 && (
                    <span style={styles.statusChip("rgba(234,179,8,0.15)", theme.gold)}>
                      {day.status.aguardando} aguardando
                    </span>
                  )}
                  {day.confirmations?.pendentes > 0 && (
                    <span style={styles.statusChip("rgba(251,191,36,0.15)", "#fbbf24")}>
                      {day.confirmations.pendentes} aguardando confirmação
                    </span>
                  )}
                  {day.confirmations?.recusados > 0 && (
                    <span style={styles.statusChip("rgba(248,113,113,0.15)", theme.dangerText)}>
                      {day.confirmations.recusados} disse(ram) que não jogou
                    </span>
                  )}
                  {day.status.cancelado > 0 && (
                    <span style={styles.statusChip("rgba(148,163,184,0.15)", theme.textMuted)}>
                      {day.status.cancelado} cancelado
                    </span>
                  )}
                </div>
              </div>

              <div style={styles.actions}>
                <button
                  onClick={() => handleExport(day.date)}
                  style={styles.btn("#10b981", "#0b1220")}
                  title="Baixar Excel com todos os treinos deste dia"
                >
                  <LuFileSpreadsheet size={12} />
                  EXCEL
                </button>
                <button
                  onClick={() => navigate(`/admin/ajustar-scores?tab=training&date=${day.date}`)}
                  style={styles.btn(theme.info, "#0b1220")}
                  title="Abrir editor de tacadas filtrado por este dia"
                >
                  <LuPencilLine size={12} />
                  AJUSTAR TACADAS
                </button>
                {isToday && (
                  <button
                    onClick={() => window.open("/ranking/dia", "_blank")}
                    style={styles.btn(theme.gold)}
                    title="Abrir ranking publico do dia atual"
                  >
                    <LuTrophy size={12} />
                    RANKING
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
