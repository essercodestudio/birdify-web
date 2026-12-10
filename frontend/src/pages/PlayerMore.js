// frontend/src/pages/PlayerMore.js
// Aba MAIS — "modo A" (Onda 2, 2026-11-24). Perfil no topo e uma lista
// simples: Meu desempenho, Histórico, Meu perfil, Painel do organizador
// (só admin do clube atual) e, separado, Sair da conta.
// Rota /mais fica dentro de PlayerShell sob PlayerRoute.
import React, { useState, useEffect, useContext } from "react";
import { useNavigate } from "react-router-dom";
import api from "../services/api";
import { getUser } from "../services/authStorage";
import { logout } from "../services/session";
import { ThemeContext, useAdminMembership } from "../App";
import { useBirdifyTheme } from "../hooks/useBirdifyTheme";
import { mediaUrl } from "../services/media";
import ProfileModal from "../components/ProfileModal";
import { LuUser, LuHistory, LuChartColumn, LuLayoutDashboard, LuLogOut, LuChevronRight, LuSmartphone } from "react-icons/lu";

const initials = (name) =>
  (name || "").split(" ").filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join("") || "J";

export default function PlayerMore() {
  const navigate = useNavigate();
  const theme = useBirdifyTheme();
  const club = useContext(ThemeContext) || {};
  const { isAdmin: isAdminOfCurrentClub } = useAdminMembership();

  const [user] = useState(() => getUser());
  const [profile, setProfile] = useState(null);
  const [profileOpen, setProfileOpen] = useState(false);
  // "Sair de todos os aparelhos" pede um segundo toque pra confirmar.
  const [confirmAll, setConfirmAll] = useState(false);
  const [allBusy, setAllBusy] = useState(false);

  useEffect(() => {
    api.get("/users/me/profile").then((r) => setProfile(r.data)).catch(() => {});
  }, []);

  const handleLogout = () => {
    // Limpa a sessão de partida antes de sair — outro usuário no mesmo
    // aparelho não pode herdar o activeGroup do anterior.
    try {
      const saved = JSON.parse(localStorage.getItem("activeGroup") || "null");
      if (saved?.id) {
        localStorage.removeItem("activeGroup");
        localStorage.removeItem(`scorecard_state_${saved.id}`);
        sessionStorage.removeItem(`scorecard_hole_${saved.id}`);
        if (saved.tournament_id != null) {
          for (let h = 1; h <= 18; h++) {
            localStorage.removeItem(`draft_scores_match_${saved.tournament_id}_hole_${h}`);
          }
        }
      }
    } catch (_) {}
    logout(navigate);
  };

  // Encerra a sessão em todo aparelho (celular perdido, conta aberta em
  // computador do clube). O servidor invalida todos os tokens desta conta.
  const handleLogoutAll = async () => {
    if (!confirmAll) { setConfirmAll(true); return; }
    setAllBusy(true);
    try {
      await api.post("/auth/logout-all");
    } catch (_) { /* mesmo com erro, sai deste aparelho */ }
    handleLogout();
  };

  const items = [
    { key: "performance", label: "Meu desempenho", Icon: LuChartColumn, onClick: () => navigate("/my-performance") },
    { key: "history", label: "Histórico de partidas", Icon: LuHistory, onClick: () => navigate("/player-history") },
    { key: "profile", label: "Meu perfil", Icon: LuUser, onClick: () => setProfileOpen(true) },
    ...(isAdminOfCurrentClub
      ? [{ key: "organizer", label: "Painel do organizador", Icon: LuLayoutDashboard, onClick: () => navigate("/dashboard") }]
      : []),
  ];

  const rowBtn = {
    display: "flex", alignItems: "center", gap: 14, width: "100%", padding: "0 16px", minHeight: 56,
    backgroundColor: "transparent", border: "none", color: theme.textMain, cursor: "pointer", textAlign: "left", fontFamily: "inherit", fontSize: 15,
  };

  return (
    <div style={{ backgroundColor: theme.bg, minHeight: "100vh", color: theme.textMain, fontFamily: theme.font }}>
      <div style={{ maxWidth: 560, margin: "0 auto", padding: "20px 20px 32px", display: "flex", flexDirection: "column", gap: 20, boxSizing: "border-box" }}>

        <section aria-label="Meu perfil" style={{ paddingTop: 16, display: "flex", flexDirection: "column", alignItems: "center", gap: 10, textAlign: "center" }}>
          {profile?.profile_photo_url ? (
            <img src={mediaUrl(profile.profile_photo_url)} alt="Foto de perfil" style={{ width: 84, height: 84, borderRadius: 42, objectFit: "cover", border: `3px solid ${theme.accent}` }} />
          ) : (
            <span style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: theme.border, border: `3px solid ${theme.accent}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 28, fontWeight: 700, boxSizing: "border-box" }}>
              {initials(user?.name)}
            </span>
          )}
          <span style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <span style={{ fontSize: 20, fontWeight: 700 }}>{user?.name || "Jogador"}</span>
            <span style={{ fontSize: 13, color: theme.textMuted }}>{club.name || user?.email || ""}</span>
          </span>
          <button
            onClick={() => setProfileOpen(true)}
            style={{ height: 40, padding: "0 16px", borderRadius: 999, border: `1px solid ${theme.border}`, backgroundColor: "transparent", color: theme.textMain, fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer" }}
          >
            Editar perfil
          </button>
        </section>

        <section aria-label="Conta e atividade" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <h2 style={{ margin: "0 0 0 4px", fontSize: 12, fontWeight: 600, color: theme.textMuted, textTransform: "uppercase", letterSpacing: 0.6 }}>Conta e atividade</h2>
          <div style={{ backgroundColor: theme.card, borderRadius: 16, overflow: "hidden" }}>
            {items.map((it, i) => (
              <button key={it.key} onClick={it.onClick} style={{ ...rowBtn, borderTop: i ? `1px solid ${theme.border}` : "none" }}>
                <it.Icon size={20} color={theme.accent} aria-hidden />
                <span style={{ flexGrow: 1 }}>{it.label}</span>
                <LuChevronRight size={18} color={theme.textMuted} aria-hidden />
              </button>
            ))}
          </div>
        </section>

        <section aria-label="Sair" style={{ backgroundColor: theme.card, borderRadius: 16, overflow: "hidden" }}>
          <button onClick={handleLogout} style={{ ...rowBtn, color: theme.dangerText, fontWeight: 600 }}>
            <LuLogOut size={20} aria-hidden />
            Sair da conta
          </button>
          <button
            onClick={handleLogoutAll}
            onBlur={() => setConfirmAll(false)}
            disabled={allBusy}
            aria-live="polite"
            style={{ ...rowBtn, borderTop: `1px solid ${theme.border}`, minHeight: 64, alignItems: "center" }}
          >
            <LuSmartphone size={20} color={theme.textSub} aria-hidden />
            <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <span style={{ fontWeight: 600, color: confirmAll ? theme.dangerText : theme.textMain }}>
                {allBusy ? "Saindo..." : confirmAll ? "Toque de novo para confirmar" : "Sair de todos os aparelhos"}
              </span>
              <span style={{ fontSize: 13, color: theme.textSub }}>
                Use se perdeu o celular ou entrou em outro aparelho
              </span>
            </span>
          </button>
        </section>
      </div>

      <ProfileModal isOpen={profileOpen} onClose={() => setProfileOpen(false)} onProfileChange={(next) => setProfile(next)} />
    </div>
  );
}
