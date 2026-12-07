// frontend/src/components/AdminNavMenu.js
// Menu do admin no "modo A" (2026-11-24): menu lateral FIXO à esquerda em
// telas largas, com os módulos separados por grupo. Em telas estreitas vira
// um header (clube + botão) que abre o mesmo menu como gaveta pela esquerda.
//
// Cada tela admin continua só renderizando <AdminNavMenu /> no topo — o
// componente cuida do resto. Em tela larga ele reserva o espaço do menu com
// padding-left no <body> enquanto estiver montado (e devolve ao desmontar),
// então nenhuma tela precisa mudar o próprio layout.
import { useContext, useEffect, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { ThemeContext } from "../App";
import { useBirdifyTheme } from "../hooks/useBirdifyTheme";
import { useIsMobile } from "../hooks/useIsMobile";
import { mediaUrl } from "../services/media";
import { logout } from "../services/session";
import { getUser } from "../services/authStorage";
import { useAdminMembership } from "../App";
import {
  LuLayoutDashboard,
  LuTrophy,
  LuFlag,
  LuLink,
  LuMapPin,
  LuPencilLine,
  LuHistory,
  LuShieldCheck,
  LuMegaphone,
  LuMenu,
  LuX,
  LuLogOut,
} from "react-icons/lu";

export const ADMIN_SIDEBAR_WIDTH = 248;
const WIDE_BREAKPOINT = 1024;

const GROUPS = [
  {
    label: null,
    items: [{ icon: LuLayoutDashboard, label: "Painel", path: "/admin/kpis" }],
  },
  {
    label: "Jogo",
    items: [
      { icon: LuTrophy, label: "Torneios", path: "/dashboard", match: ["/dashboard", "/tournament"] },
      { icon: LuFlag, label: "Treino do dia", path: "/admin/treinos" },
      { icon: LuLink, label: "Circuitos e ligas", path: "/circuits" },
    ],
  },
  {
    label: "Campo",
    items: [{ icon: LuMapPin, label: "Campos e buracos", path: "/courses" }],
  },
  {
    label: "Placar",
    items: [
      { icon: LuPencilLine, label: "Ajustar tacadas", path: "/admin/ajustar-scores" },
      { icon: LuHistory, label: "Histórico de ajustes", path: "/admin/scores-auditoria" },
    ],
  },
  {
    label: "Clube",
    // "Configurações" (cores/logo) saiu em 2026-12-05: visual agora é do Super Admin.
    items: [
      { icon: LuMegaphone, label: "Patrocinadores", path: "/admin/patrocinadores" },
    ],
  },
];

function initials(name) {
  return (name || "")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join("") || "A";
}

export default function AdminNavMenu() {
  const theme = useBirdifyTheme();
  const club = useContext(ThemeContext);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isNarrow = useIsMobile(WIDE_BREAKPOINT);
  const [open, setOpen] = useState(false);
  const user = getUser();
  const { isPlatformAdmin } = useAdminMembership();
  const groups = isPlatformAdmin
    ? [...GROUPS, { label: "Birdify", items: [{ icon: LuShieldCheck, label: "Super Admin", path: "/plataforma" }] }]
    : GROUPS;

  // Tela larga: reserva o espaço do menu fixo no <body> enquanto montado.
  useEffect(() => {
    if (isNarrow) return undefined;
    const prev = document.body.style.paddingLeft;
    document.body.style.paddingLeft = `${ADMIN_SIDEBAR_WIDTH}px`;
    return () => { document.body.style.paddingLeft = prev; };
  }, [isNarrow]);

  // Gaveta (tela estreita): Esc fecha e trava o scroll do fundo.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  // Some a gaveta se a tela ficar larga com ela aberta.
  useEffect(() => { if (!isNarrow) setOpen(false); }, [isNarrow]);

  const isActive = (item) =>
    (item.match || [item.path]).some((p) => pathname === p || pathname.startsWith(p + "/"));

  const go = (path) => { setOpen(false); navigate(path); };

  const itemStyle = (active) => ({
    display: "flex",
    alignItems: "center",
    gap: 12,
    width: "100%",
    minHeight: 40,
    padding: "0 12px",
    borderRadius: 10,
    border: "none",
    backgroundColor: active ? theme.card : "transparent",
    boxShadow: active ? `inset 3px 0 0 ${theme.accent}` : "none",
    color: active ? theme.textMain : theme.textSub,
    fontSize: 14,
    fontWeight: active ? 600 : 500,
    textAlign: "left",
    cursor: "pointer",
  });

  const clubBlock = (
    <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "0 6px", minWidth: 0 }}>
      {club?.logo_url ? (
        <img src={mediaUrl(club.logo_url)} alt="" style={{ width: 36, height: 36, objectFit: "contain", borderRadius: 10, flexShrink: 0 }} />
      ) : (
        <span style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: theme.card, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, fontWeight: 700, color: theme.accent, flexShrink: 0 }}>
          {initials(club?.name || "Birdify")}
        </span>
      )}
      <span style={{ display: "flex", flexDirection: "column", gap: 1, minWidth: 0 }}>
        <span style={{ fontSize: 14, fontWeight: 700, color: theme.textMain, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {club?.name || "Birdify"}
        </span>
        <span style={{ fontSize: 12, color: theme.textMuted }}>Painel do clube</span>
      </span>
    </div>
  );

  const menu = (
    <>
      {clubBlock}
      <nav aria-label="Menu do admin" style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        {groups.map((group, gi) => (
          <div key={group.label || gi} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            {group.label && (
              <span style={{ fontSize: 11, fontWeight: 600, color: theme.textMuted, textTransform: "uppercase", letterSpacing: 0.8, padding: "0 12px 6px" }}>
                {group.label}
              </span>
            )}
            {group.items.map((item) => {
              const Icon = item.icon;
              const active = isActive(item);
              return (
                <button
                  key={item.path}
                  className="anm-item"
                  onClick={() => go(item.path)}
                  aria-current={active ? "page" : undefined}
                  style={itemStyle(active)}
                >
                  <Icon size={18} color={active ? theme.accent : "currentColor"} aria-hidden />
                  {item.label}
                </button>
              );
            })}
          </div>
        ))}
      </nav>
      <div style={{ marginTop: "auto", borderTop: `1px solid ${theme.card}`, paddingTop: 14, display: "flex", alignItems: "center", gap: 10 }}>
        <span style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: theme.border, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 600, color: theme.textMain, flexShrink: 0 }}>
          {initials(user?.name)}
        </span>
        <span style={{ flexGrow: 1, minWidth: 0, fontSize: 13, fontWeight: 600, color: theme.textMain, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {user?.name || "Admin"}
        </span>
        <button
          className="anm-exit"
          onClick={() => logout(navigate)}
          aria-label="Sair da conta"
          title="Sair"
          style={{ width: 44, height: 44, borderRadius: 8, border: "none", backgroundColor: "transparent", color: theme.textMuted, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
        >
          <LuLogOut size={18} />
        </button>
      </div>
    </>
  );

  const panelStyle = {
    position: "fixed",
    top: 0,
    left: 0,
    height: "100vh",
    width: ADMIN_SIDEBAR_WIDTH,
    backgroundColor: theme.sidebar,
    borderRight: `1px solid ${theme.card}`,
    padding: "20px 14px",
    boxSizing: "border-box",
    overflowY: "auto",
    display: "flex",
    flexDirection: "column",
    gap: 22,
  };

  const hoverCss = (
    <style>{`
      .anm-item:hover { background-color: ${theme.card} !important; color: ${theme.textMain} !important; }
      .anm-exit:hover { background-color: rgba(239, 68, 68, 0.12) !important; color: ${theme.danger} !important; }
    `}</style>
  );

  if (!isNarrow) {
    return (
      <>
        {hoverCss}
        <aside style={{ ...panelStyle, zIndex: 900 }}>{menu}</aside>
      </>
    );
  }

  return (
    <>
      {hoverCss}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, paddingBottom: 14, marginBottom: 20, borderBottom: `1px solid ${theme.border}` }}>
        {clubBlock}
        <button
          onClick={() => setOpen(true)}
          aria-label="Abrir menu"
          style={{ width: 44, height: 44, backgroundColor: "transparent", color: theme.textMain, border: `1px solid ${theme.border}`, borderRadius: 10, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}
        >
          <LuMenu size={20} />
        </button>
      </div>

      {open && (
        <div onClick={() => setOpen(false)} style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0, 0, 0, 0.55)", zIndex: 1000 }} />
      )}
      <aside
        aria-hidden={!open}
        style={{
          ...panelStyle,
          width: `min(${ADMIN_SIDEBAR_WIDTH + 32}px, 85vw)`,
          zIndex: 1001,
          transform: open ? "translateX(0)" : "translateX(-100%)",
          transition: "transform 0.25s ease",
          pointerEvents: open ? "auto" : "none",
        }}
      >
        <button
          onClick={() => setOpen(false)}
          aria-label="Fechar menu"
          style={{ position: "absolute", top: 14, right: 10, width: 44, height: 44, backgroundColor: "transparent", color: theme.textMuted, border: "none", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
        >
          <LuX size={18} />
        </button>
        {menu}
      </aside>
    </>
  );
}
