// frontend/src/App.js
import React, { useState, useEffect, useContext, useCallback, createContext, Suspense, lazy } from "react";
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from "react-router-dom";
import api from "./services/api";
import syncService from "./services/syncService";
import { getToken, getUser, updateUser } from "./services/authStorage";
import { useIsMobile } from "./hooks/useIsMobile";

// Importação das Páginas
import Login from "./pages/Login";
import Register from "./pages/Register";
import Dashboard from "./pages/Dashboard";
import TournamentManager from "./pages/TournamentManager";
import PlayerHome from "./pages/PlayerHome";
import Scorecard from "./pages/Scorecard";
import Leaderboard from "./pages/Leaderboard";
import CourseManager from "./pages/CourseManager";
import DailyTraining from "./pages/DailyTraining";
import TrainingScorecard from './pages/TrainingScorecard';
import TrainingLeaderboard from './pages/TrainingLeaderboard';
import TrainingRankingPublic from './pages/TrainingRankingPublic';
import PlayerHistory from './pages/PlayerHistory';
import MyPerformance from './pages/MyPerformance';
import CircuitManagement from './pages/CircuitManagement';
import CircuitRankingPublic from './pages/CircuitRankingPublic';
import AdminKPIs from './pages/AdminKPIs';
import AdminSponsors from './pages/AdminSponsors';
import AdminScoreEditor from './pages/AdminScoreEditor';
import AdminScoreAuditLog from './pages/AdminScoreAuditLog';
import AdminTrainings from './pages/AdminTrainings';
import CoursePreview from './pages/CoursePreview';
import AdminNoAccess from './pages/AdminNoAccess';
import PlayerMore from './pages/PlayerMore';
import PlayerRankings from './pages/PlayerRankings';
import PlayerTournaments from './pages/PlayerTournaments';
import TournamentDetail from './pages/TournamentDetail';
import PlayerShell from './components/PlayerShell';
import PlatformHome from './pages/platform/PlatformHome';
import PlatformClub from './pages/platform/PlatformClub';
import PlatformPlayers from './pages/platform/PlatformPlayers';
import BlockedScreen from './pages/BlockedScreen';
import { useBirdifyTheme } from './hooks/useBirdifyTheme';

// Importação da LGPD e Recuperação de Senha
import LGPDBanner from "./pages/LGPDBanner";
import Privacidade from "./pages/Privacidade";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import NotFound from "./pages/NotFound";

// Rota dev-only: /dev/scorephoto-preview.
// process.env.NODE_ENV é substituído em build time; em produção IS_DEV vira
// constante `false` e o Terser elimina o ramo — nenhum chunk async da preview
// é gerado, nem a Route é montada.
const IS_DEV = process.env.NODE_ENV !== "production";
const ScorephotoPreview = IS_DEV ? lazy(() => import("./pages/ScorephotoPreview")) : null;

// ─── helpers ──────────────────────────────────────────────────────────────────
const MEDIA_BASE = process.env.REACT_APP_MEDIA_URL
  ?? (process.env.NODE_ENV === "production" ? "" : "http://localhost:3001");
const mediaUrl = (url) => {
  if (!url) return "";
  return url.startsWith("http") ? url : MEDIA_BASE + url;
};

// --- 1. CRIANDO A "MEMÓRIA GLOBAL" DO CAMALEÃO ---
export const ThemeContext = createContext();

// Isolamento multi-tenant do admin (2026-08-27): admin sem vínculo em
// club_admins pro clube do domínio atual se comporta como jogador comum.
// AdminRoute e itens de menu admin consultam este contexto (que faz
// preflight em GET /api/admin/me) em vez de olhar só o role local.
// Item 6 (2026-08-28): adminOf lista os clubes em que o user tem vinculo em
// club_admins (id/name/domain). Alimenta a tela AdminNoAccess (link direto
// pro dominio correto do admin cross-tenant) e o RootRoute abaixo.
const AdminMembershipContext = createContext({ loading: true, isAdmin: false, isPlatformAdmin: false, adminOf: [], refresh: () => {} });
export const useAdminMembership = () => useContext(AdminMembershipContext);

function AdminMembershipProvider({ isLoggedIn, children }) {
  const [state, setState] = useState({ loading: true, isAdmin: false, isPlatformAdmin: false, adminOf: [] });
  // Ler o token direto do storage em cada refresh (nao via prop isLoggedIn),
  // porque isLoggedIn no App.js so re-inicializa em outras abas via
  // 'storage' event — mesma aba fica stale apos login/logout. Login.js chama
  // refresh() manualmente apos setSession pra atualizar o contexto.
  const refresh = useCallback(async () => {
    if (!getToken()) { setState({ loading: false, isAdmin: false, isPlatformAdmin: false, adminOf: [] }); return false; }
    setState((s) => ({ ...s, loading: true }));
    try {
      const res = await api.get("/admin/me");
      // Atualiza nome/papel guardados no login com o que está no banco (2026-12-15).
      const me = res.data?.me;
      const stored = getUser();
      if (me && stored && Number(stored.id) === Number(me.id) && (stored.role !== me.role || stored.name !== me.name)) {
        updateUser({ ...stored, role: me.role, name: me.name });
      }
      const isAdmin = !!res.data?.isAdminOfCurrentClub;
      const adminOf = Array.isArray(res.data?.admin_of) ? res.data.admin_of : [];
      setState({ loading: false, isAdmin, isPlatformAdmin: !!res.data?.isPlatformAdmin, adminOf });
      return isAdmin;
    } catch (err) {
      // 401: o interceptor já leva ao login. Sem rede / servidor instável:
      // estado de erro com "Tentar de novo" (antes o admin via "Acesso
      // restrito" como se tivesse perdido o acesso) — 2026-12-15.
      const unreachable = !err?.response || err.response.status >= 500;
      setState({ loading: false, isAdmin: false, isPlatformAdmin: false, adminOf: [], error: unreachable });
      return false;
    }
  }, []);
  // Sincroniza quando isLoggedIn muda em outras abas (via storage event).
  useEffect(() => { refresh(); }, [refresh, isLoggedIn]);
  return (
    <AdminMembershipContext.Provider value={{ ...state, refresh }}>
      {children}
    </AdminMembershipContext.Provider>
  );
}

const ProtectedRoute = ({ children }) => {
  const token = getToken();
  if (!token) return <Navigate to="/login" replace />;
  // Valida também o objeto user — token órfão (ex: logout que só removeu "user",
  // ou storage corrompido) não pode readmitir alguém nem quebrar telas que leem user.name.
  const user = getUser();
  if (!user || !user.id) return <Navigate to="/login" replace />;
  return children;
};

// AdminRoute reescrito: além de role ADMIN, valida vínculo com o clube do
// dominio atual via /api/admin/me. Sem vinculo -> redireciona pra "/"
// silenciosamente (mesma UX de player comum), nao mostra tela de erro.
// Spinner discreto enquanto o preflight carrega (tipicamente <200ms).
function MembershipError({ onRetry }) {
  return (
    <div role="alert" style={{ backgroundColor: "#0f172a", minHeight: "100vh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 14, padding: 24, textAlign: "center", color: "#f8fafc" }}>
      <p style={{ margin: 0, fontSize: 15, color: "#cbd5e1", maxWidth: 320, lineHeight: 1.5 }}>
        Não foi possível conferir seu acesso. Confira a internet e tente de novo.
      </p>
      <button type="button" onClick={onRetry}
        style={{ minHeight: 48, padding: "0 22px", borderRadius: 12, border: "none", backgroundColor: "#22c55e", color: "#052e16", fontWeight: 700, fontSize: 15, cursor: "pointer" }}>
        Tentar de novo
      </button>
    </div>
  );
}

const AdminRoute = ({ children }) => {
  // Hook chamado ANTES de qualquer early return — regra do react-hooks.
  const { loading, isAdmin, error, refresh } = useAdminMembership();
  const token = getToken();
  if (!token) return <Navigate to="/login" replace />;
  const user = getUser();
  if (!user || !user.id) return <Navigate to="/login" replace />;
  if (loading) {
    return (
      <div style={{ backgroundColor: "#0f172a", minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", color: "#94a3b8", fontSize: 13 }}>
        Carregando…
      </div>
    );
  }
  if (error) return <MembershipError onRetry={refresh} />;
  if (!isAdmin) return <Navigate to="/" replace />;
  return children;
};

// PlatformRoute: painel do Super Admin (/plataforma). A permissão real é
// conferida no servidor (/api/platform exige platform_admins); aqui só evita
// mostrar a tela pra quem não é.
const PlatformRoute = ({ children }) => {
  const { loading, isPlatformAdmin } = useAdminMembership();
  const token = getToken();
  if (!token) return <Navigate to="/login" replace />;
  if (loading) {
    return (
      <div style={{ backgroundColor: "#0f172a", minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", color: "#94a3b8", fontSize: 13 }}>
        Carregando…
      </div>
    );
  }
  if (!isPlatformAdmin) return <Navigate to="/" replace />;
  return children;
};

// Endereço do painel do dono: admin.birdify.com.br (em qualquer ambiente,
// host começando com "admin." abre direto o Super Admin).
export const isPlatformHost = () => /^admin\./.test(window.location.hostname);

// Item 6 (2026-08-28): rota "/" decide destino conforme papel + vinculo.
//   - sem token         → /login
//   - PLAYER            → PlayerHome envolto em PlayerShell (bottom nav)
//   - ADMIN + vinculo   → /dashboard (nunca ve tela de jogador)
//   - ADMIN sem vinculo → AdminNoAccess (com links pros clubes que administra)
// Sem este wrapper, admin sem vinculo caia em PlayerHome se comportando como
// jogador comum — exatamente o que a regra de produto quer proibir.
// Onda C · C.1 (2026-09-12): PlayerHome ganha PlayerShell (bottom nav).
// AdminNoAccess NÃO recebe o shell — é tela de "não pertence aqui".
const RootRoute = ({ hasSponsorBar }) => {
  const { loading, isAdmin, isPlatformAdmin, adminOf, error, refresh } = useAdminMembership();
  const token = getToken();
  if (!token) return <Navigate to="/login" replace />;
  const user = getUser();
  if (!user || !user.id) return <Navigate to="/login" replace />;
  // Jogador não precisa esperar a checagem de admin (2026-12-15): com a API
  // lenta, a home aparecia só depois de ~10 s de "Carregando…".
  if (loading && user.role !== "ADMIN" && !isPlatformHost()) {
    return (
      <PlayerShell hasSponsorBar={hasSponsorBar}>
        <PlayerHome />
      </PlayerShell>
    );
  }
  if (loading) {
    return (
      <div style={{ backgroundColor: "#0f172a", minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", color: "#94a3b8", fontSize: 13 }}>
        Carregando…
      </div>
    );
  }
  if (isPlatformAdmin && isPlatformHost()) return <Navigate to="/plataforma" replace />;
  if (user.role === "ADMIN") {
    if (error) return <MembershipError onRetry={refresh} />;
    if (isAdmin) return <Navigate to="/dashboard" replace />;
    // Admin sem vinculo NO CLUBE atual — mesmo que admin_of tenha outros.
    // Renderiza AdminNoAccess (tela com lista de dominios corretos + Sair).
    return <AdminNoAccess />;
  }
  return (
    <PlayerShell hasSponsorBar={hasSponsorBar}>
      <PlayerHome />
    </PlayerShell>
  );
};

// PlayerRoute: rotas de fluxo de jogador (scorecard, treino, tee time, etc.).
// Alem do requireAuth padrao, redireciona admin de volta pra "/" — que por sua
// vez roteia pra /dashboard (se admin do clube) ou AdminNoAccess (se cross-tenant).
// Nunca permite renderizar UI de jogador pra admin.
const PlayerRoute = ({ children }) => {
  const token = getToken();
  if (!token) return <Navigate to="/login" replace />;
  const user = getUser();
  if (!user || !user.id) return <Navigate to="/login" replace />;
  if (user.role === "ADMIN") return <Navigate to="/" replace />;
  return children;
};

function App() {
  // Tema guardado da última visita (2026-12-15): o app abre na hora, mesmo
  // com a API lenta; o /theme atualiza logo em seguida.
  const [clubTheme, setClubTheme] = useState(() => {
    try {
      const c = JSON.parse(localStorage.getItem("birdify_theme_cache") || "null");
      return c && c.host === window.location.hostname ? c.theme : null;
    } catch { return null; }
  });
  const [isLoading, setIsLoading] = useState(() => clubTheme === null);
  const [globalSponsors, setGlobalSponsors] = useState([]);
  const [isLoggedIn, setIsLoggedIn] = useState(() => !!getToken());
  const isMobile = useIsMobile();

  // --- 2. O DESPERTAR DO CAMALEÃO ---
  useEffect(() => {
    const fetchTheme = async () => {
      try {
        const response = await api.get("/theme", { timeout: 6000 });
        const data = response.data;
        if (!data || typeof data !== "object" || !data.id) throw new Error("tema inválido");

        setClubTheme(data);
        try {
          localStorage.setItem("birdify_theme_cache", JSON.stringify({ host: window.location.hostname, theme: data }));
        } catch (_) { /* sem espaço: segue sem cache */ }

        // Identidade na aba do navegador
        document.title = data.name ? `${data.name} | Birdify` : "Birdify Golf";

        if (data.favicon_url || data.logo_url) {
          const favicon = document.getElementById("favicon");
          if (favicon) {
            favicon.href = mediaUrl(data.favicon_url || data.logo_url);
          }
        }

        // Injeção de Estilos CSS
        if (data.primary_color) {
          document.documentElement.style.setProperty('--color-primary', data.primary_color);
        }
        if (data.background_color) {
          document.documentElement.style.setProperty('--color-bg', data.background_color);
        }

      } catch (error) {
        console.error("Erro ao carregar tema. Usando o guardado ou o padrão Birdify:", error);

        setClubTheme((cached) => cached || { 
          id: 1, 
          name: "Birdify", 
          primary_color: "#22c55e", 
          logo_url: ""
        });
        if (!document.title || document.title === "React App") document.title = "Birdify Golf";
      } finally {
        setIsLoading(false);
      }
    };

    fetchTheme();
  }, []);

  // Clube bloqueado no meio do uso (API respondeu 423): troca a tela.
  useEffect(() => {
    const onBlocked = (e) => setClubTheme((t) => ({ ...(t || {}), blocked: true, block_message: e.detail || t?.block_message }));
    window.addEventListener("birdify:club-blocked", onBlocked);
    return () => window.removeEventListener("birdify:club-blocked", onBlocked);
  }, []);

  useEffect(() => {
    api.get("/circuits/club-sponsors")
      .then(r => setGlobalSponsors(Array.isArray(r.data) ? r.data : []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const sync = () => setIsLoggedIn(!!getToken());
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  // Gerenciador de reconexão global: registra listener 'online' uma única vez
  // e tenta drenar a fila ao abrir o app (útil quando o usuário voltou após F5
  // com tacadas pendentes do treino anterior).
  useEffect(() => { syncService.bootstrap(); }, []);

  if (isLoading) {
    return (
      <div style={{ backgroundColor: "#0f172a", minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff" }}>
        Carregando sistema...
      </div>
    );
  }

  // Barra global de patrocinadores: SÓ no mobile. Desktop tem mais espaço lateral
  // pra sponsors aparecerem em outros lugares; o rodapé fixo era pra economizar
  // scroll no celular. A rota /circuits/club-sponsors é pública.
  const showSponsorBar = isMobile && globalSponsors.length > 0;

  return (
    // --- 3. ABRAÇANDO O SITE COM O CONTEXTO DE CORES ---
    <ThemeContext.Provider value={clubTheme}>
     <AdminMembershipProvider isLoggedIn={isLoggedIn}>
      <Router>
        <BodyTheme />
        <ClubGate blocked={!!clubTheme?.blocked} message={clubTheme?.block_message}>
        <LGPDBanner />

        <div style={{ paddingBottom: showSponsorBar ? "65px" : 0 }}>
          <Routes>
            <Route path="/" element={<RootRoute hasSponsorBar={showSponsorBar} />} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password/:token" element={<ResetPassword />} />

            {/* Telas de gerenciamento admin (torneios, grupos, campos, circuitos) —
                AdminRoute com preflight de vinculo. Antes eram ProtectedRoute,
                o que deixava player logado abrir e admin cross-tenant enxergar
                dados do clube errado (fix 2026-08-27). */}
            <Route path="/dashboard" element={<AdminRoute><Dashboard /></AdminRoute>} />
            <Route path="/tournament/:id" element={<AdminRoute><TournamentManager /></AdminRoute>} />

            {/* FULL-SCREEN: cartão imersivo do torneio/treino — SEM bottom nav
                do jogador (a nav atrapalharia o fluxo de marcação). */}
            <Route path="/scorecard/:groupId" element={<PlayerRoute><Scorecard /></PlayerRoute>} />
            <Route path="/training-scorecard/:groupId" element={<PlayerRoute><TrainingScorecard /></PlayerRoute>} />

            <Route path="/leaderboard/:tournamentId" element={<Leaderboard />} />
            <Route path="/courses" element={<AdminRoute><CourseManager /></AdminRoute>} />
            {/* Rota legada: PlayerDashboard foi unificado com JoinGame em PlayerHome ("/") */}
            <Route path="/player" element={<Navigate to="/" replace />} />

            {/* ROTAS DE JOGADOR COM BOTTOM NAV (Onda C · Fase C.1):
                envoltas por PlayerShell — nav aparece embaixo em todas.
                Placeholders /torneios /rankings /mais renderizam PlayerHome
                temporariamente; ganham conteúdo próprio nas fases C.2/C.3/C.4. */}
            <Route element={<PlayerShell hasSponsorBar={showSponsorBar} />}>
              <Route path="/daily-training" element={<PlayerRoute><DailyTraining /></PlayerRoute>} />
              <Route path="/player-history" element={<PlayerRoute><PlayerHistory /></PlayerRoute>} />
              <Route path="/my-performance" element={<PlayerRoute><MyPerformance /></PlayerRoute>} />
              <Route path="/torneios" element={<PlayerRoute><PlayerTournaments /></PlayerRoute>} />
              <Route path="/torneios/:id" element={<PlayerRoute><TournamentDetail /></PlayerRoute>} />
              <Route path="/rankings" element={<PlayerRoute><PlayerRankings /></PlayerRoute>} />
              <Route path="/mais" element={<PlayerRoute><PlayerMore /></PlayerRoute>} />
            </Route>

            {/* Ranking do dia completo (gênero e handicap) exige login; o link
                compartilhável sem login é /treino/:groupId/ranking e /ranking/dia. */}
            <Route path="/training-leaderboard" element={<ProtectedRoute><TrainingLeaderboard /></ProtectedRoute>} />
            <Route path="/treino/:groupId/ranking" element={<TrainingRankingPublic />} />
            {/* Rota pública sem âncora — link compartilhável do dia inteiro do clube.
                Usada como fallback do botão de share quando o usuário não veio
                do próprio scorecard (não tem returnGroupId no state). */}
            <Route path="/ranking/dia" element={<TrainingRankingPublic />} />
            <Route path="/circuits" element={<AdminRoute><CircuitManagement /></AdminRoute>} />
            <Route path="/ranking/:circuitId" element={<CircuitRankingPublic />} />
            <Route path="/admin/kpis" element={<AdminRoute><AdminKPIs /></AdminRoute>} />
            {/* Identidade visual saiu do admin do clube (2026-12-05): agora é do Super Admin. */}
            <Route path="/admin/clube" element={<Navigate to="/admin/kpis" replace />} />
            <Route path="/plataforma" element={<PlatformRoute><PlatformHome /></PlatformRoute>} />
            <Route path="/plataforma/clube/:id" element={<PlatformRoute><PlatformClub /></PlatformRoute>} />
            <Route path="/plataforma/jogadores" element={<PlatformRoute><PlatformPlayers /></PlatformRoute>} />
            {/* Reserva de tee time saiu do escopo (2026-11-24): links antigos voltam pro início. */}
            <Route path="/tee-times" element={<Navigate to="/" replace />} />
            <Route path="/my-bookings" element={<Navigate to="/" replace />} />
            <Route path="/admin/tee-settings" element={<Navigate to="/admin/kpis" replace />} />
            <Route path="/admin/tee-bookings" element={<Navigate to="/admin/kpis" replace />} />
            <Route path="/admin/patrocinadores" element={<AdminRoute><AdminSponsors /></AdminRoute>} />
            <Route path="/admin/ajustar-scores" element={<AdminRoute><AdminScoreEditor /></AdminRoute>} />
            <Route path="/admin/scores-auditoria" element={<AdminRoute><AdminScoreAuditLog /></AdminRoute>} />
            <Route path="/admin/treinos" element={<AdminRoute><AdminTrainings /></AdminRoute>} />
            <Route path="/campo/:courseId" element={<CoursePreview />} />

            <Route path="/privacidade" element={<Privacidade />} />

            {/* DEV-ONLY: preview do Scorephoto com dados mockados */}
            {IS_DEV && ScorephotoPreview && (
              <Route
                path="/dev/scorephoto-preview"
                element={
                  <Suspense fallback={<div style={{ padding: 24, color: "#f8fafc" }}>Carregando preview...</div>}>
                    <ScorephotoPreview />
                  </Suspense>
                }
              />
            )}

            {/* Catch-all: qualquer rota desconhecida cai numa 404 amigável, não em tela branca */}
            <Route path="*" element={<NotFound />} />
          </Routes>
        </div>

        {showSponsorBar && <SponsorBarGate sponsors={globalSponsors} />}
        </ClubGate>
      </Router>
     </AdminMembershipProvider>
    </ThemeContext.Provider>
  );
}

export default App;

// Fundo da página e esquema de cores do navegador seguem o tema do clube
// (escuro, claro ou automático) — evita "faixa" escura no tema claro.
function BodyTheme() {
  const theme = useBirdifyTheme();
  useEffect(() => {
    document.body.style.backgroundColor = theme.bg;
    document.documentElement.style.colorScheme = theme.mode;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme.bg);
  }, [theme.bg, theme.mode]);
  return null;
}

// Clube bloqueado pelo Super Admin: tela de bloqueio no lugar do app.
// Passam: /login (pra o dono entrar) e o próprio Super Admin.
function ClubGate({ blocked, message, children }) {
  const { pathname } = useLocation();
  const { isPlatformAdmin } = useAdminMembership();
  if (!blocked) return children;
  if (isPlatformAdmin || getUser()?.is_platform_admin) return children;
  if (pathname === "/login") return children;
  return <BlockedScreen message={message} />;
}

// Patrocinadores são do clube — não aparecem no painel do Super Admin.
function SponsorBarGate({ sponsors }) {
  const { pathname } = useLocation();
  if (pathname.startsWith("/plataforma")) return null;
  return <GlobalSponsorsBar sponsors={sponsors} />;
}

function GlobalSponsorsBar({ sponsors }) {
  return (
    <div style={{
      position: "fixed",
      bottom: 0, left: 0, right: 0,
      backgroundColor: "#ffffff",
      boxShadow: "0 -2px 10px rgba(0,0,0,0.05)",
      zIndex: 9999,
      overflowX: "auto",
      WebkitOverflowScrolling: "touch",
      scrollbarWidth: "none",
    }}>
      <div style={{
        display: "flex",
        alignItems: "center",
        minWidth: "max-content",
        height: "65px",
        padding: "0 8px",
      }}>
        {sponsors.map((sp, idx) => (
          <React.Fragment key={sp.id}>
            {idx > 0 && (
              <div style={{
                width: "1px",
                height: "25px",
                backgroundColor: "#e2e8f0",
                flexShrink: 0,
                alignSelf: "center",
              }} />
            )}
            <div style={{ flexShrink: 0 }}>
              {sp.link_url ? (
                <a href={sp.link_url} target="_blank" rel="noopener noreferrer" style={{ display: "flex", textDecoration: "none" }}>
                  <LogoSlot sp={sp} />
                </a>
              ) : (
                <LogoSlot sp={sp} />
              )}
            </div>
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}

function LogoSlot({ sp }) {
  return sp.logo_url ? (
    <div style={{
      width: "100px",
      height: "45px",
      padding: "6px",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      flexShrink: 0,
    }}>
      <img
        src={mediaUrl(sp.logo_url)}
        alt={sp.name}
        style={{
          maxWidth: "100%",
          maxHeight: "100%",
          objectFit: "contain",
          display: "block",
        }}
      />
    </div>
  ) : (
    <div style={{
      width: "100px",
      height: "45px",
      padding: "6px",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      flexShrink: 0,
    }}>
      <span style={{ fontSize: "12px", fontWeight: "600", color: "#374151", whiteSpace: "nowrap", textAlign: "center" }}>
        {sp.name}
      </span>
    </div>
  );
}