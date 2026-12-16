// frontend/src/pages/PlayerTournaments.js
// Aba TORNEIOS — "modo A" (Onda 2, 2026-11-24). Filtro Abertos / Inscrito /
// Concluídos; todos os cards com a mesma anatomia (capa, formato, nome,
// situação, data, local, rodapé). Aberto abre /torneios/:id; concluído segue
// pro /leaderboard/:id-:slug (classificação final), como já era.
import React, { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import api from "../services/api";
import { getUser } from "../services/authStorage";
import { useBirdifyTheme } from "../hooks/useBirdifyTheme";
import { mediaUrl } from "../services/media";
import { LuCalendarDays, LuMapPin, LuTrophy } from "react-icons/lu";

const TZ = "America/Sao_Paulo";

function dataCurta(iso, comHora = true) {
  if (!iso) return "--";
  const d = new Date(iso);
  const dia = d.toLocaleDateString("pt-BR", { weekday: "short", day: "numeric", month: "short", timeZone: TZ }).replace(/\./g, "");
  if (!comHora) return dia;
  const hora = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
  return `${dia} · ${hora.replace(":00", "h").replace(":", "h").replace(/^0/, "")}`;
}

function slugify(name) {
  return (name || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)+/g, "");
}

const TABS = [
  { id: "abertos", label: "Abertos" },
  { id: "inscrito", label: "Inscrito" },
  { id: "concluidos", label: "Concluídos" },
];

export default function PlayerTournaments() {
  const navigate = useNavigate();
  const theme = useBirdifyTheme();

  const [user] = useState(() => getUser());
  const [tournaments, setTournaments] = useState(null); // null = carregando
  const [tab, setTab] = useState("abertos");
  const [err, setErr] = useState("");

  const fetchTournaments = useCallback(async (userId) => {
    try {
      const res = await api.get(`/tournaments/list?user_id=${userId}`);
      setTournaments(res.data);
    } catch (e) {
      setErr("Não foi possível carregar os torneios.");
      setTournaments([]);
    }
  }, []);

  useEffect(() => {
    if (!user) { navigate("/login"); return; }
    fetchTournaments(user.id);
  }, [user, fetchTournaments, navigate]);

  const all = Array.isArray(tournaments) ? tournaments : [];
  const lista = {
    abertos: all.filter((t) => t.status === "OPEN"),
    inscrito: all.filter((t) => t.status === "OPEN" && Number(t.is_subscribed) > 0),
    concluidos: all.filter((t) => t.status === "concluido").slice().reverse(),
  }[tab];

  const chip = { fontSize: 11, fontWeight: 600, backgroundColor: theme.bg, color: theme.textSub, borderRadius: 999, padding: "4px 10px" };
  const badge = (tipo) => ({
    flexShrink: 0, fontSize: 11, fontWeight: 600, borderRadius: 999, padding: "4px 10px",
    ...(tipo === "inscrito"
      ? { color: theme.accentText, border: `1px solid ${theme.accent}` }
      : tipo === "aberto"
        ? { color: theme.bg, backgroundColor: theme.textSub }
        : { color: theme.textSub, border: `1px solid ${theme.border}` }),
  });
  const empty = {
    textAlign: "center", padding: 32, color: theme.textMuted, backgroundColor: theme.card,
    border: `1px dashed ${theme.border}`, borderRadius: 16, fontSize: 14,
  };

  const renderCard = (t) => {
    const concluido = t.status === "concluido";
    const inscrito = Number(t.is_subscribed) > 0;
    const tipo = concluido ? "fim" : inscrito ? "inscrito" : "aberto";
    const status = concluido ? "Concluído" : inscrito ? "Inscrito" : "Inscrições abertas";
    const local = t.course_name
      ? `${t.course_name}${t.course_city ? ` · ${t.course_city}/${t.course_state}` : ""}`
      : "Local a definir";
    const rodape = concluido
      ? "Ver classificação final"
      : t.registration_deadline
        ? `Inscrições até ${dataCurta(t.registration_deadline, false)}`
        : "Toque para ver detalhes";
    const ir = concluido
      ? () => navigate(`/leaderboard/${t.id}-${slugify(t.name)}`)
      : () => navigate(`/torneios/${t.id}`);

    return (
      <button
        key={t.id}
        onClick={ir}
        aria-label={`Ver torneio ${t.name}`}
        style={{ backgroundColor: theme.card, border: `1px solid ${theme.border}`, borderRadius: 16, overflow: "hidden", display: "flex", flexDirection: "column", padding: 0, textAlign: "left", cursor: "pointer", color: theme.textMain, fontFamily: "inherit", width: "100%" }}
      >
        <span
          style={{
            height: 92, width: "100%", boxSizing: "border-box", backgroundColor: theme.border,
            backgroundImage: t.cover_image_path ? `url(${mediaUrl(t.cover_image_path)})` : "none",
            backgroundSize: "cover", backgroundPosition: "center",
            display: "flex", alignItems: "flex-end", padding: 12, gap: 6,
            opacity: concluido ? 0.8 : 1,
          }}
        >
          <span style={chip}>{t.format === "tee_time" ? "Tee time" : "Shotgun"}</span>
          {t.modality === "doubles" && <span style={chip}>Duplas</span>}
          {Number(t.total_rounds) > 1 && <span style={chip}>{t.total_rounds} rodadas</span>}
        </span>
        <span style={{ padding: "14px 16px 16px", display: "flex", flexDirection: "column", gap: 10, width: "100%", boxSizing: "border-box" }}>
          <span style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
            <span style={{ fontSize: 16, fontWeight: 600 }}>{t.name}</span>
            <span style={badge(tipo)}>{status}</span>
          </span>
          <span style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13, color: theme.textMuted }}>
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}><LuCalendarDays size={16} aria-hidden />{dataCurta(t.start_date, !concluido)}</span>
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}><LuMapPin size={16} aria-hidden />{local}</span>
          </span>
          <span style={{ fontSize: 12, color: theme.textSub, borderTop: `1px solid ${theme.border}`, paddingTop: 10 }}>{rodape}</span>
        </span>
      </button>
    );
  };

  const vazio = {
    abertos: ["Nenhum torneio aberto no momento", "Quando seu clube abrir um torneio, ele aparece aqui."],
    inscrito: ["Você não está inscrito em nenhum torneio", "Veja os abertos e faça sua inscrição."],
    concluidos: ["Nenhum torneio concluído ainda", "Os resultados aparecem aqui quando o torneio terminar."],
  }[tab];

  return (
    <div style={{ backgroundColor: theme.bg, minHeight: "100vh", color: theme.textMain, fontFamily: theme.font }}>
      <div style={{ maxWidth: 560, margin: "0 auto", padding: "20px 20px 32px", display: "flex", flexDirection: "column", gap: 18, boxSizing: "border-box" }}>
        <header style={{ paddingTop: 8, display: "flex", flexDirection: "column", gap: 4 }}>
          <h1 style={{ margin: 0, fontSize: 26, fontWeight: 700, letterSpacing: -0.4 }}>Torneios</h1>
          <span style={{ fontSize: 13, color: theme.textMuted }}>Inscreva-se e acompanhe resultados</span>
        </header>

        <div role="tablist" aria-label="Filtro de torneios" style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", backgroundColor: theme.card, borderRadius: 12, padding: 4, gap: 4 }}>
          {TABS.map((t) => {
            const sel = tab === t.id;
            return (
              <button
                key={t.id}
                role="tab"
                aria-selected={sel}
                onClick={() => setTab(t.id)}
                style={{ height: 40, border: "none", borderRadius: 9, fontFamily: "inherit", fontSize: 14, cursor: "pointer", backgroundColor: sel ? theme.border : "transparent", color: sel ? theme.textMain : theme.textMuted, fontWeight: sel ? 600 : 500 }}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {err && <div style={{ ...empty, color: theme.danger, borderColor: theme.danger }}>{err}</div>}

        {tournaments === null ? (
          <div style={empty}>Carregando torneios…</div>
        ) : lista.length === 0 ? (
          <div style={empty}>
            <LuTrophy size={26} color={theme.textMuted} style={{ marginBottom: 8 }} aria-hidden />
            <div style={{ fontSize: 15, color: theme.textMain, fontWeight: 600, marginBottom: 4 }}>{vazio[0]}</div>
            <div style={{ fontSize: 13 }}>{vazio[1]}</div>
          </div>
        ) : (
          lista.map(renderCard)
        )}
      </div>
    </div>
  );
}
