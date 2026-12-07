// frontend/src/pages/BlockedScreen.js
// Tela mostrada quando o Super Admin bloqueia o clube (2026-12-05). O sistema
// continua rodando, mas ninguém do clube usa: jogadores e admin veem só a
// mensagem definida no painel da plataforma.
import React, { useContext } from "react";
import { LuLock } from "react-icons/lu";
import { ThemeContext } from "../App";
import { useBirdifyTheme } from "../hooks/useBirdifyTheme";
import { mediaUrl } from "../services/media";
import { getToken, clearSession } from "../services/authStorage";

export default function BlockedScreen({ message }) {
  const theme = useBirdifyTheme();
  const club = useContext(ThemeContext);
  const logged = !!getToken();

  return (
    <main style={{ minHeight: "100vh", backgroundColor: theme.bg, color: theme.textMain, fontFamily: theme.font, display: "flex", alignItems: "center", justifyContent: "center", padding: 16, boxSizing: "border-box" }}>
      <div style={{ width: "100%", maxWidth: 440, backgroundColor: theme.card, border: `1px solid ${theme.border}`, borderRadius: 16, padding: "32px 24px", display: "flex", flexDirection: "column", alignItems: "center", gap: 16, textAlign: "center", boxShadow: theme.shadow.sm }}>
        {club?.logo_url ? (
          <img src={mediaUrl(club.logo_url)} alt={club?.name || ""} style={{ maxHeight: 56, maxWidth: 180, objectFit: "contain" }} />
        ) : (
          <span style={{ fontSize: 18, fontWeight: 700 }}>{club?.name || "Birdify"}</span>
        )}
        <span style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: theme.cardLight, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <LuLock size={24} color={theme.textMain} aria-hidden />
        </span>
        <h1 style={{ ...theme.text.h2, margin: 0 }}>Acesso suspenso</h1>
        <p style={{ ...theme.text.body, fontSize: 15, color: theme.textSub, margin: 0, whiteSpace: "pre-line" }}>
          {message || "O acesso a este clube está temporariamente suspenso."}
        </p>
        {logged && (
          <button
            type="button"
            onClick={() => { clearSession(); window.location.href = "/login"; }}
            style={{ marginTop: 8, minHeight: 44, padding: "0 20px", borderRadius: 10, border: `1px solid ${theme.border}`, backgroundColor: "transparent", color: theme.textMain, fontSize: 14, fontWeight: 600, cursor: "pointer" }}
          >
            Sair da conta
          </button>
        )}
      </div>
    </main>
  );
}
