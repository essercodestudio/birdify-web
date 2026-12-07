// frontend/src/components/AddPartners.js
// Sala de espera do Treino do dia (modo A · Onda 3): o marcador adiciona os
// parceiros do clube pelo nome, sem que eles precisem do celular agora. Desde
// 2026-12-02 quem é adicionado já entra valendo (sem confirmação depois).
//
// Props: groupId, players (lista atual da sala), onChange() pra recarregar,
//        theme (useBirdifyTheme), maxPlayers (padrão 4).
import React, { useEffect, useState } from "react";
import api from "../services/api";
import { LuSearch, LuPlus } from "react-icons/lu";

export default function AddPartners({ groupId, players, onChange, theme, maxPlayers = 4 }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState([]);
  const [recent, setRecent] = useState(true);
  const [busy, setBusy] = useState(null);
  const [erro, setErro] = useState("");

  const cheio = players.length >= maxPlayers;
  const naSala = new Set(players.map((p) => p.id));

  // Busca com pequeno atraso; sem texto, mostra quem jogou com você recentemente.
  useEffect(() => {
    if (cheio) return undefined;
    let cancel = false;
    const t = setTimeout(() => {
      api.get(`/training/players/search?q=${encodeURIComponent(q.trim())}`)
        .then((r) => {
          if (cancel) return;
          setResults(r.data?.players || []);
          setRecent(!!r.data?.recent);
        })
        .catch(() => { if (!cancel) setResults([]); });
    }, q.trim().length >= 2 ? 250 : 0);
    return () => { cancel = true; clearTimeout(t); };
  }, [q, cheio]);

  const add = async (p) => {
    setBusy(p.id);
    setErro("");
    try {
      await api.post("/training/add-player", { group_id: Number(groupId), user_id: p.id });
      setQ("");
      onChange?.();
    } catch (e) {
      setErro(e.response?.data?.message || "Não foi possível adicionar.");
    } finally {
      setBusy(null);
    }
  };

  if (cheio) {
    return <div style={{ fontSize: 13, color: theme.textMuted }}>Grupo completo ({maxPlayers} jogadores).</div>;
  }

  const lista = results.filter((p) => !naSala.has(p.id));

  return (
    <section aria-label="Adicionar parceiros" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <label style={{ display: "flex", alignItems: "center", gap: 10, height: 48, padding: "0 14px", borderRadius: 12, backgroundColor: theme.card, border: `1px solid ${theme.border}` }}>
        <LuSearch size={18} color={theme.textMuted} aria-hidden />
        <span style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>Buscar jogador do clube</span>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar jogador do clube"
          style={{ flexGrow: 1, minWidth: 0, border: "none", background: "transparent", color: theme.textMain, fontFamily: "inherit", fontSize: 15, outline: "none" }}
        />
      </label>

      {lista.length > 0 && (
        <span style={{ fontSize: 12, fontWeight: 600, color: theme.textMuted, textTransform: "uppercase", letterSpacing: 0.6, padding: "0 4px" }}>
          {recent ? "Jogaram com você recentemente" : "Jogadores do clube"}
        </span>
      )}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {lista.map((p) => (
          <button
            key={p.id}
            onClick={() => add(p)}
            disabled={busy === p.id}
            style={{ height: 40, padding: "0 14px 0 10px", borderRadius: 999, border: `1px solid ${theme.border}`, backgroundColor: theme.card, color: theme.textMain, fontFamily: "inherit", fontSize: 14, cursor: busy === p.id ? "wait" : "pointer", display: "flex", alignItems: "center", gap: 6 }}
          >
            <LuPlus size={16} color={theme.accent} aria-hidden />
            {p.name}
          </button>
        ))}
        {q.trim().length >= 2 && lista.length === 0 && (
          <span style={{ fontSize: 13, color: theme.textMuted }}>
            Ninguém encontrado. Quem nunca jogou no clube entra pelo código da sala.
          </span>
        )}
      </div>
      {erro && <span role="alert" style={{ fontSize: 13, color: theme.dangerText }}>{erro}</span>}
    </section>
  );
}
