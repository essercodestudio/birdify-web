// frontend/src/pages/PlayerHome.js
// Início do jogador — "modo A" (Onda 2, 2026-11-24).
// Ordem da tela: partida em andamento (torneio OU treino) → ações rápidas →
// próximo torneio → resumo do seu jogo. A lógica de entrar por código,
// handicaps do grupo e retomar/limpar sessão de torneio é a mesma de antes.
import React, { useState, useEffect, useCallback, useContext } from "react";
import api, { friendlyMessage } from "../services/api";
import { getUser } from "../services/authStorage";
import { useNavigate } from "react-router-dom";
import { ThemeContext } from "../App";
import { useBirdifyTheme } from "../hooks/useBirdifyTheme";
import { mediaUrl } from "../services/media";
import ProfileModal from "../components/ProfileModal";
import HoleGrid from "../components/HoleGrid";
import { LuFlag, LuHash, LuPlay, LuChevronRight, LuClock, LuCircleCheck, LuCircleX, LuWifiOff } from "react-icons/lu";

const TZ = "America/Sao_Paulo";
const todayBRT = () => new Date().toLocaleDateString("sv-SE", { timeZone: TZ });
const dayBRT = (iso) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: TZ });
const monthShort = (iso) =>
  new Date(iso).toLocaleDateString("pt-BR", { month: "short", timeZone: TZ }).replace(".", "");
const dayNum = (iso) => new Date(iso).toLocaleDateString("pt-BR", { day: "numeric", timeZone: TZ });
const hourLabel = (iso) =>
  new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: TZ }).replace(":00", "h").replace(":", "h").replace(/^0/, "");
const signed = (n) => (n > 0 ? "+" : "") + n.toFixed(1).replace(".", ",");
const initials = (name) =>
  (name || "").split(" ").filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join("");

function PlayerHome() {
  const navigate = useNavigate();
  const club = useContext(ThemeContext) || {};
  const theme = useBirdifyTheme();

  const [user, setUser] = useState(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profile, setProfile] = useState(null);

  // Entrar por código (grupo de torneio)
  const [joinOpen, setJoinOpen] = useState(false);
  const [accessCode, setAccessCode] = useState("");
  const [pendingGroup, setPendingGroup] = useState(null);
  const [groupPlayers, setGroupPlayers] = useState([]);
  const [handicaps, setHandicaps] = useState({});
  const [showHandicapModal, setShowHandicapModal] = useState(false);

  // Partida em andamento: torneio (localStorage validado no servidor) ou treino do dia.
  const [activeSession, setActiveSession] = useState(null); // { group, tournament }
  const [activeTraining, setActiveTraining] = useState(null); // { group_id, status }
  const [offline, setOffline] = useState(false);

  const [nextTournament, setNextTournament] = useState(null);
  const [perf, setPerf] = useState(null);

  // Treino com confirmação (Onda 3): partidas em que alguém me adicionou e
  // que esperam a minha resposta (48h). answered guarda o retorno na sessão.
  const [pendings, setPendings] = useState([]);
  const [gridOpen, setGridOpen] = useState(null);
  const [answered, setAnswered] = useState({});

  // Limpa TODOS os vestígios da sessão de partida de torneio (activeGroup +
  // snapshots por groupId + rascunhos por tournamentId). Mesmo padrão do Scorecard.
  const clearMatchSession = useCallback((groupId, tournamentId) => {
    localStorage.removeItem("activeGroup");
    if (groupId != null) {
      localStorage.removeItem(`scorecard_state_${groupId}`);
      sessionStorage.removeItem(`scorecard_hole_${groupId}`);
    }
    if (tournamentId != null) {
      for (let h = 1; h <= 18; h++) {
        localStorage.removeItem(`draft_scores_match_${tournamentId}_hole_${h}`);
      }
    }
  }, []);

  useEffect(() => {
    const parsedUser = getUser();
    if (!parsedUser) {
      navigate("/login");
      return;
    }
    setUser(parsedUser);

    api.get("/users/me/profile").then((res) => setProfile(res.data)).catch(() => {});

    api.get("/training/confirmations/pending")
      .then((res) => setPendings(Array.isArray(res.data) ? res.data : []))
      .catch(() => {});

    // Treino do dia em andamento (aguardando ou ativo, só de hoje).
    // Sem sinal: usa o treino guardado no aparelho para o jogador continuar
    // marcando (as tacadas vão para a fila offline) — 2026-12-15.
    api.get(`/training/current?user_id=${parsedUser.id}`)
      .then((res) => { if (res.data?.group_id) setActiveTraining(res.data); })
      .catch((err) => {
        if (err.response) return;
        setOffline(true);
        try {
          const t = JSON.parse(localStorage.getItem("activeTrainingGroup") || "null");
          if (t?.id && (t.status === "aguardando" || t.status === "ativo")) {
            setActiveTraining({ group_id: t.id, status: t.status });
          }
        } catch (_) { /* nada guardado */ }
      });

    // Próximo torneio: o primeiro aberto de hoje em diante; inscrito tem prioridade.
    api.get(`/tournaments/list?user_id=${parsedUser.id}`)
      .then((res) => {
        const hoje = todayBRT();
        const futuros = (Array.isArray(res.data) ? res.data : []).filter((t) => t.status === "OPEN" && dayBRT(t.start_date) >= hoje);
        const inscrito = futuros.find((t) => Number(t.is_subscribed) > 0);
        setNextTournament(inscrito || futuros[0] || null);
      })
      .catch(() => {});

    // Resumo do jogo: média acima do par por tipo de buraco (últimas 20 rodadas).
    api.get("/players/me/performance?period=last20")
      .then((res) => setPerf(res.data))
      .catch(() => {});

    // Continuar partida de torneio: valida o activeGroup salvo contra o servidor.
    (async () => {
      let saved;
      try { saved = JSON.parse(localStorage.getItem("activeGroup") || "null"); }
      catch { saved = null; }
      if (!saved?.id || !saved?.tournament_id) return;

      // TTL de segurança: 7 dias.
      const savedAt = saved.savedAt || 0;
      const TTL_MS = 7 * 24 * 60 * 60 * 1000;
      if (savedAt && Date.now() - savedAt > TTL_MS) {
        clearMatchSession(saved.id, saved.tournament_id);
        return;
      }

      try {
        const res = await api.get(`/tournaments/${saved.tournament_id}`);
        const tournament = res.data;
        if (!tournament || tournament.status !== "OPEN") {
          clearMatchSession(saved.id, saved.tournament_id);
          return;
        }
        // Multi-rodada: grupo de rodada cujo dia BRT já passou não vale mais.
        const totalRounds = Number(tournament.total_rounds) || 1;
        const savedRound = Number(saved.round_number) || 1;
        if (totalRounds > 1 && Array.isArray(tournament.rounds)) {
          const info = tournament.rounds.find((r) => Number(r.round_number) === savedRound);
          if (info?.round_date && dayBRT(info.round_date) < todayBRT()) {
            clearMatchSession(saved.id, saved.tournament_id);
            return;
          }
        }
        setActiveSession({ group: saved, tournament });
      } catch (err) {
        // 404 = torneio apagado → limpa. Falha de rede → mantém pra tentar depois.
        if (err.response?.status === 404) clearMatchSession(saved.id, saved.tournament_id);
      }
    })();
  }, [navigate, clearMatchSession]);

  // ── Entrar no grupo do torneio por código (lógica inalterada) ──────────────
  const handleJoinGroup = async (e) => {
    e.preventDefault();
    if (!navigator.onLine) {
      alert("Sem conexão com a internet. Aguarde o sinal voltar para entrar no grupo.");
      return;
    }
    try {
      const res = await api.post("/groups/join", { access_code: accessCode, user_id: user.id });
      const group = res.data.group;
      // ask_handicap=0 pula o modal de handicaps e vai direto pro Scorecard.
      const askHandicap = Number(group.ask_handicap ?? 1) === 1;
      const listRes = await api.get(`/groups/list/${group.tournament_id}`);
      const myGroup = listRes.data.find((g) => g.id === group.id) || group;

      if (askHandicap && myGroup.players && myGroup.players.length > 0) {
        setPendingGroup(group);
        setGroupPlayers(myGroup.players);
        const initial = {};
        myGroup.players.forEach((p) => {
          initial[p.id] = p.handicap !== null && p.handicap !== undefined ? p.handicap : "";
        });
        setHandicaps(initial);
        setJoinOpen(false);
        setShowHandicapModal(true);
      } else {
        localStorage.setItem("activeGroup", JSON.stringify({
          ...group,
          round_number: group.round_number ? Number(group.round_number) : 1,
          savedAt: Date.now(),
        }));
        navigate(`/scorecard/${group.id}`);
      }
    } catch (error) {
      alert(friendlyMessage(error, "Não foi possível entrar na partida."));
    }
  };

  const submitHandicaps = async () => {
    if (!navigator.onLine) {
      alert("Aguarde a conexão voltar para confirmar os handicaps. Seus dados estão preenchidos na tela.");
      return;
    }
    for (const p of groupPlayers) {
      if (handicaps[p.id] === "" || handicaps[p.id] === undefined) {
        alert(`Por favor, insira o handicap de ${p.name}`);
        return;
      }
    }
    const playersData = groupPlayers.map((p) => ({ user_id: p.id, handicap: parseFloat(handicaps[p.id]) }));
    try {
      await api.put("/groups/save-handicaps", { group_id: pendingGroup.id, players_data: playersData });
      localStorage.setItem("activeGroup", JSON.stringify({
        ...pendingGroup,
        round_number: pendingGroup.round_number ? Number(pendingGroup.round_number) : 1,
        savedAt: Date.now(),
      }));
      setShowHandicapModal(false);
      navigate(`/scorecard/${pendingGroup.id}`);
    } catch (error) {
      alert(friendlyMessage(error, "Não foi possível salvar os handicaps."));
    }
  };

  const respond = async (groupId, decision) => {
    try {
      await api.post("/training/confirmations/respond", { group_id: groupId, decision });
      setAnswered((a) => ({ ...a, [groupId]: decision }));
    } catch (e) {
      alert(e.response?.data?.message || "Não foi possível responder agora.");
    }
  };

  const handleDismissSession = () => {
    if (!activeSession) return;
    if (!window.confirm("Sair desta partida? A pontuação já salva no servidor não será perdida, mas o app não vai mais oferecer retomar.")) return;
    clearMatchSession(activeSession.group.id, activeSession.group.tournament_id);
    setActiveSession(null);
  };

  if (!user) return null;

  // ── Estilos modo A ─────────────────────────────────────────────────────────
  const card = { backgroundColor: theme.card, border: `1px solid ${theme.border}`, borderRadius: 16 };
  const sectionTitle = { margin: 0, fontSize: 16, fontWeight: 600, color: theme.textMain };
  const linkBtn = { background: "none", border: "none", padding: "0 4px", minHeight: 44, color: theme.accentText, fontSize: 13, fontWeight: 600, cursor: "pointer" };
  const primaryBtn = {
    height: 48, width: "100%", borderRadius: 12, border: "none",
    backgroundColor: theme.accent, color: theme.accentContrast,
    fontSize: 15, fontWeight: 700, cursor: "pointer",
    display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
  };
  const secondaryBtn = {
    height: 48, width: "100%", borderRadius: 12, border: `1px solid ${theme.border}`,
    backgroundColor: "transparent", color: theme.textMain, fontSize: 15, fontWeight: 600, cursor: "pointer",
  };
  const overlay = {
    position: "fixed", inset: 0, zIndex: 10001, // acima da GlobalSponsorsBar (9999)
    backgroundColor: "rgba(15, 23, 42, 0.9)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16,
  };
  const modal = { ...card, width: "100%", maxHeight: "90vh", overflowY: "auto", padding: 24, boxSizing: "border-box" };

  // Partida em andamento: torneio tem prioridade (tem sessão local pra retomar).
  const andamento = activeSession
    ? {
        titulo: activeSession.tournament.name,
        sub: activeSession.group.group_name || "Meu grupo",
        ir: () => navigate(`/scorecard/${activeSession.group.id}`),
        sair: handleDismissSession,
      }
    : activeTraining
      ? {
          titulo: "Treino do dia",
          sub: activeTraining.status === "ativo" ? "Partida em andamento" : "Sala aberta, aguardando início",
          ir: () => navigate(`/training-scorecard/${activeTraining.group_id}`),
        }
      : null;

  const byPar = perf?.by_par || [];
  const temRodadas = (perf?.rounds_analyzed || 0) > 0;

  return (
    <div style={{ backgroundColor: theme.bg, minHeight: "100vh", color: theme.textMain, fontFamily: theme.font }}>
      <div style={{ maxWidth: 560, margin: "0 auto", padding: "20px 20px 32px", display: "flex", flexDirection: "column", gap: 20, boxSizing: "border-box" }}>

        {offline && (
          <div role="status" style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", borderRadius: 12, backgroundColor: theme.card, border: `1px solid ${theme.border}`, fontSize: 14, color: theme.textMain }}>
            <LuWifiOff size={18} aria-hidden style={{ flex: "none", color: theme.textMuted }} />
            <span>Sem conexão. Você pode continuar marcando; as tacadas são enviadas quando o sinal voltar.</span>
          </div>
        )}

        {/* Cabeçalho */}
        <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, paddingTop: 8 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
            <span style={{ fontSize: 13, color: theme.textMuted, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {club.name || "Birdify"}
            </span>
            <span style={{ fontSize: 22, fontWeight: 700, letterSpacing: -0.3 }}>
              Olá, {user.name.split(" ")[0]}
            </span>
          </div>
          <button
            onClick={() => setProfileOpen(true)}
            aria-label="Abrir meu perfil"
            style={{ width: 44, height: 44, borderRadius: 22, border: "none", padding: 0, cursor: "pointer", backgroundColor: theme.border, color: theme.textMain, fontSize: 15, fontWeight: 600, flexShrink: 0, overflow: "hidden" }}
          >
            {profile?.profile_photo_url ? (
              <img src={mediaUrl(profile.profile_photo_url)} alt="Foto de perfil" style={{ width: 44, height: 44, objectFit: "cover" }} />
            ) : (
              initials(user.name)
            )}
          </button>
        </header>

        {/* Confirmar partidas em que fui adicionado */}
        {pendings.map((pd) => {
          const resp = answered[pd.group_id];
          if (resp) {
            const ok = resp === "confirmar";
            return (
              <section key={pd.group_id} aria-live="polite" style={{ ...card, borderColor: ok ? theme.accent : theme.border, padding: 16, display: "flex", alignItems: "center", gap: 12 }}>
                {ok ? <LuCircleCheck size={24} color={theme.accent} aria-hidden /> : <LuCircleX size={24} color={theme.textSub} aria-hidden />}
                <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  <span style={{ fontSize: 15, fontWeight: 600 }}>{ok ? "Partida confirmada" : "Você saiu desta partida"}</span>
                  <span style={{ fontSize: 13, color: theme.textMuted }}>
                    {ok ? `${pd.total_strokes} tacadas já contam no ranking e no seu desempenho.` : "O clube foi avisado. Nada conta no seu histórico."}
                  </span>
                </span>
              </section>
            );
          }
          const diff = Number(pd.score_to_par);
          const prazo = new Date(pd.deadline).toLocaleString("pt-BR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: TZ }).replace(/\./g, "");
          return (
            <section key={pd.group_id} aria-label="Confirme sua partida" style={{ ...card, borderColor: "#fbbf24", padding: 16, display: "flex", flexDirection: "column", gap: 14 }}>
              <span style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, fontWeight: 700, color: theme.goldText, textTransform: "uppercase", letterSpacing: 0.6 }}>
                <LuClock size={16} aria-hidden /> Confirme sua partida
              </span>
              <span style={{ fontSize: 16, fontWeight: 600, lineHeight: 1.4 }}>
                {pd.added_by_name || "Um parceiro"} registrou um treino do dia com você
              </span>
              <span style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 13, color: theme.textMuted }}>
                <span>{new Date(pd.created_at).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: TZ })}{pd.course_name ? ` · ${pd.course_name}` : ""} · {pd.holes_played} buracos</span>
                {pd.partners?.length > 0 && <span>Grupo: {pd.partners.join(", ")}</span>}
              </span>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", backgroundColor: theme.bg, borderRadius: 12, padding: "12px 14px" }}>
                <span style={{ fontSize: 13, color: theme.textSub }}>Seu resultado</span>
                <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ fontSize: 22, fontWeight: 800 }}>{pd.total_strokes}</span>
                  <span style={{ fontSize: 13, fontWeight: 800, padding: "4px 8px", borderRadius: 6, ...(diff < 0 ? { background: "rgba(74,222,128,0.15)", color: theme.successText } : diff > 0 ? { background: "rgba(239,68,68,0.15)", color: theme.dangerText } : { background: "rgba(148,163,184,0.10)", color: theme.textSub }) }}>
                    {diff === 0 ? "E" : diff > 0 ? `+${diff}` : diff}
                  </span>
                </span>
              </div>
              <button
                onClick={() => setGridOpen(gridOpen === pd.group_id ? null : pd.group_id)}
                aria-expanded={gridOpen === pd.group_id}
                style={{ ...linkBtn, alignSelf: "center", minHeight: 40 }}
              >
                {gridOpen === pd.group_id ? "Esconder buraco a buraco" : "Ver buraco a buraco"}
              </button>
              {gridOpen === pd.group_id && <HoleGrid holes={pd.holes} />}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1.4fr", gap: 10 }}>
                <button onClick={() => respond(pd.group_id, "recusar")} style={{ ...secondaryBtn, height: 52 }}>Não joguei</button>
                <button onClick={() => respond(pd.group_id, "confirmar")} style={{ ...primaryBtn, height: 52 }}>Confirmar</button>
              </div>
              <span style={{ fontSize: 12, color: theme.textMuted, textAlign: "center" }}>
                Responda até {prazo}. Tacada errada? Confirme e peça o ajuste ao clube.
              </span>
            </section>
          );
        })}

        {/* Partida em andamento */}
        {andamento && (
          <section aria-label="Partida em andamento" style={{ ...card, padding: 16, display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.accent }} />
              <span style={{ fontSize: 12, fontWeight: 600, color: theme.accentText, textTransform: "uppercase", letterSpacing: 0.6 }}>
                Partida em andamento
              </span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
              <span style={{ fontSize: 17, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{andamento.titulo}</span>
              <span style={{ fontSize: 13, color: theme.textMuted }}>{andamento.sub}</span>
            </div>
            <button onClick={andamento.ir} style={primaryBtn}>
              <LuPlay size={18} aria-hidden /> Continuar partida
            </button>
            {andamento.sair && (
              <button onClick={andamento.sair} style={{ ...linkBtn, color: theme.textMuted, alignSelf: "center" }}>
                Sair desta partida
              </button>
            )}
          </section>
        )}

        {/* Ações rápidas */}
        <section aria-label="Ações rápidas" style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12 }}>
          {[
            { Icon: LuFlag, titulo: "Treino do dia", sub: "Criar ou entrar numa sala", onClick: () => navigate("/daily-training") },
            { Icon: LuHash, titulo: "Entrar com código", sub: "Grupo de torneio", onClick: () => setJoinOpen(true) },
          ].map(({ Icon, titulo, sub, onClick }) => (
            <button
              key={titulo}
              onClick={onClick}
              style={{ ...card, padding: 16, minHeight: 96, display: "flex", flexDirection: "column", gap: 12, alignItems: "flex-start", textAlign: "left", cursor: "pointer", color: theme.textMain, fontFamily: "inherit" }}
            >
              <Icon size={24} color={theme.accent} aria-hidden />
              <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <span style={{ fontSize: 15, fontWeight: 600 }}>{titulo}</span>
                <span style={{ fontSize: 12, color: theme.textMuted }}>{sub}</span>
              </span>
            </button>
          ))}
        </section>

        {/* Próximo torneio */}
        <section aria-label="Próximo torneio" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h2 style={sectionTitle}>Próximo torneio</h2>
            <button onClick={() => navigate("/torneios")} style={linkBtn}>Ver todos</button>
          </div>
          {nextTournament ? (
            <button
              onClick={() => navigate(`/torneios/${nextTournament.id}`)}
              style={{ ...card, padding: 14, display: "flex", gap: 14, alignItems: "center", textAlign: "left", cursor: "pointer", color: theme.textMain, fontFamily: "inherit" }}
            >
              <span style={{ width: 52, height: 56, borderRadius: 12, backgroundColor: theme.border, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <span style={{ fontSize: 11, color: theme.textSub, textTransform: "uppercase" }}>{monthShort(nextTournament.start_date)}</span>
                <span style={{ fontSize: 20, fontWeight: 700, lineHeight: 1.1 }}>{dayNum(nextTournament.start_date)}</span>
              </span>
              <span style={{ display: "flex", flexDirection: "column", gap: 4, flexGrow: 1, minWidth: 0 }}>
                <span style={{ fontSize: 15, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{nextTournament.name}</span>
                <span style={{ fontSize: 13, color: theme.textMuted }}>
                  {nextTournament.format === "tee_time" ? "Tee time" : "Shotgun"} {hourLabel(nextTournament.start_date)}
                  {nextTournament.course_name ? ` · ${nextTournament.course_name}` : ""}
                </span>
              </span>
              {Number(nextTournament.is_subscribed) > 0 ? (
                <span style={{ fontSize: 11, fontWeight: 600, color: theme.accentText, border: `1px solid ${theme.accent}`, borderRadius: 999, padding: "4px 8px", flexShrink: 0 }}>Inscrito</span>
              ) : (
                <LuChevronRight size={18} color={theme.textMuted} aria-hidden />
              )}
            </button>
          ) : (
            <div style={{ ...card, padding: 16, fontSize: 14, color: theme.textMuted }}>Nenhum torneio marcado por enquanto.</div>
          )}
        </section>

        {/* Seu jogo */}
        <section aria-label="Resumo do seu jogo" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h2 style={sectionTitle}>Seu jogo</h2>
            <button onClick={() => navigate("/my-performance")} style={linkBtn}>Desempenho</button>
          </div>
          {temRodadas ? (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 10 }}>
                {byPar.map((b) => (
                  <div key={b.par} style={{ backgroundColor: theme.card, borderRadius: 12, padding: 12, display: "flex", flexDirection: "column", gap: 4 }}>
                    <span style={{ fontSize: 20, fontWeight: 700, color: b.holes_count ? (b.avg_diff > 0 ? theme.dangerText : theme.successText) : theme.textMuted }}>
                      {b.holes_count ? signed(b.avg_diff) : "–"}
                    </span>
                    <span style={{ fontSize: 12, color: theme.textMuted }}>Média par {b.par}</span>
                  </div>
                ))}
              </div>
              <span style={{ fontSize: 12, color: theme.textMuted }}>
                Tacadas acima do par por buraco · {perf.rounds_analyzed} {perf.rounds_analyzed === 1 ? "rodada" : "rodadas"} ({perf.period_label?.toLowerCase()})
              </span>
            </>
          ) : (
            <div style={{ ...card, padding: 16, fontSize: 14, color: theme.textMuted }}>
              Jogue sua primeira partida para ver sua análise aqui.
            </div>
          )}
        </section>
      </div>

      <ProfileModal isOpen={profileOpen} onClose={() => setProfileOpen(false)} onProfileChange={(next) => setProfile(next)} />

      {/* Entrar com código (grupo de torneio) */}
      {joinOpen && (
        <div style={overlay} onClick={() => setJoinOpen(false)}>
          <div style={{ ...modal, maxWidth: 400 }} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="join-title">
            <h2 id="join-title" style={{ margin: "0 0 6px", fontSize: 20, fontWeight: 700, textAlign: "center" }}>Entrar com código</h2>
            <p style={{ margin: "0 0 20px", fontSize: 14, color: theme.textMuted, textAlign: "center" }}>
              Digite o código do seu grupo no torneio.
            </p>
            <form onSubmit={handleJoinGroup} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <label htmlFor="join-code" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>Código do grupo</label>
              <input
                id="join-code"
                type="text"
                placeholder="A1B2"
                value={accessCode}
                onChange={(e) => setAccessCode(e.target.value.toUpperCase())}
                required
                maxLength={6}
                autoFocus
                style={{ height: 64, borderRadius: 14, border: `2px solid ${accessCode ? theme.accent : theme.border}`, backgroundColor: theme.bg, color: theme.textMain, textAlign: "center", fontSize: 26, fontWeight: 800, letterSpacing: 6, textTransform: "uppercase", outline: "none", boxSizing: "border-box", width: "100%" }}
              />
              <button type="submit" style={primaryBtn}>Entrar no grupo</button>
              <button type="button" onClick={() => setJoinOpen(false)} style={secondaryBtn}>Voltar</button>
            </form>
          </div>
        </div>
      )}

      {/* Handicaps do grupo */}
      {showHandicapModal && (
        <div style={overlay}>
          <div style={{ ...modal, maxWidth: 420 }} role="dialog" aria-modal="true" aria-labelledby="hcp-title">
            <h2 id="hcp-title" style={{ margin: "0 0 6px", fontSize: 20, fontWeight: 700 }}>Antes de começar</h2>
            <p style={{ margin: "0 0 16px", fontSize: 14, color: theme.textMuted }}>
              Confira o handicap informado de cada jogador. Ele é usado no ranking Net.
            </p>
            <div style={{ backgroundColor: theme.bg, borderRadius: 12, overflow: "hidden" }}>
              {groupPlayers.map((p, i) => (
                <label key={p.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "12px 14px", borderTop: i ? `1px solid ${theme.border}` : "none" }}>
                  <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                    <span style={{ fontSize: 15, fontWeight: 600 }}>{p.name}</span>
                    <span style={{ fontSize: 12, color: theme.textMuted }}>
                      {p.gender === "M" || p.gender === "Masculino" ? "Masculino" : "Feminino"}
                    </span>
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    inputMode="decimal"
                    placeholder="0,0"
                    aria-label={`Handicap de ${p.name}`}
                    value={handicaps[p.id] ?? ""}
                    onChange={(e) => setHandicaps({ ...handicaps, [p.id]: e.target.value })}
                    style={{ width: 88, height: 44, borderRadius: 10, border: `1px solid ${theme.border}`, backgroundColor: theme.card, color: theme.textMain, textAlign: "center", fontSize: 18, fontWeight: 700, boxSizing: "border-box" }}
                  />
                </label>
              ))}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: 10, marginTop: 20 }}>
              <button onClick={() => setShowHandicapModal(false)} style={secondaryBtn}>Voltar</button>
              <button onClick={submitHandicaps} style={primaryBtn}>Começar partida</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default PlayerHome;
