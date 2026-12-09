// frontend/src/pages/platform/PlatformPlayers.js
// Super Admin — jogadores cadastrados e o clube (domínio) onde cada um se
// cadastrou (2026-12-08). Jogador antigo aparece como "estimado": o clube foi
// deduzido da primeira partida, porque o cadastro antigo não gravava isso.
import React, { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { LuSearch } from "react-icons/lu";
import api from "../../services/api";
import { useIsMobile } from "../../hooks/useIsMobile";
import { PT, Shell, Card, Btn, Input, Badge, Notice, inputStyle, fmtDate, errMsg } from "./ui";

const PAGE = 50;

function ClubTag({ p }) {
  if (!p.signup_club_id) return <span style={{ color: PT.textMuted }}>Sem registro</span>;
  return (
    <span style={{ display: "inline-flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
      <span style={{ fontWeight: 600 }}>{p.signup_club_name || `Clube #${p.signup_club_id}`}</span>
      <span style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <span style={{ fontSize: 13, color: PT.textMuted }}>{p.signup_club_domain}</span>
        {p.signup_club_source === "estimado" && <Badge tone="yellow">estimado</Badge>}
      </span>
    </span>
  );
}

export default function PlatformPlayers() {
  const isMobile = useIsMobile(900);
  const [params, setParams] = useSearchParams();
  const club = params.get("clube") || "";
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [data, setData] = useState({ total: 0, players: [], summary: [] });
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);
  const [error, setError] = useState(null);

  // Busca espera a pessoa parar de digitar.
  useEffect(() => {
    const t = setTimeout(() => setTerm(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  const load = useCallback(async (offset = 0) => {
    try {
      setError(null);
      if (offset === 0) setLoading(true); else setMore(true);
      const res = await api.get("/platform/players", { params: { club: club || undefined, q: term || undefined, limit: PAGE, offset } });
      setData((d) => ({
        total: res.data.total,
        summary: res.data.summary,
        players: offset === 0 ? res.data.players : [...d.players, ...res.data.players],
      }));
    } catch (e) {
      setError(errMsg(e, "Não foi possível carregar os jogadores."));
    } finally {
      setLoading(false);
      setMore(false);
    }
  }, [club, term]);

  useEffect(() => { load(0); }, [load]);

  const setClub = (v) => {
    const next = new URLSearchParams(params);
    if (v) next.set("clube", v); else next.delete("clube");
    setParams(next, { replace: true });
  };

  const totalAll = data.summary.reduce((acc, s) => acc + s.n, 0);
  const estimados = data.summary.reduce((acc, s) => acc + s.estimados, 0);

  const chip = (value, label, n) => {
    const sel = club === value;
    return (
      <button
        key={value || "all"}
        type="button"
        onClick={() => setClub(value)}
        aria-pressed={sel}
        style={{ textAlign: "left", backgroundColor: sel ? PT.cardLight : PT.card, border: `1px solid ${sel ? PT.accent : PT.border}`, borderRadius: 12, padding: "12px 14px", color: PT.textMain, cursor: "pointer", display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}
      >
        <span style={{ fontSize: 13, color: PT.textSub, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{label}</span>
        <span style={{ fontSize: 22, fontWeight: 800 }}>{n}</span>
      </button>
    );
  };

  return (
    <Shell>
      <div>
        <h1 style={{ ...PT.text.h1, margin: 0 }}>Jogadores</h1>
        <p style={{ margin: "4px 0 0", fontSize: 14, color: PT.textMuted }}>
          Contas de jogador do Birdify e o clube (endereço) onde cada uma foi criada.
        </p>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 10 }}>
        {chip("", "Todos os cadastros", totalAll)}
        {data.summary.filter((s) => s.club_id).map((s) => chip(String(s.club_id), s.club_name || `Clube #${s.club_id}`, s.n))}
        {data.summary.some((s) => !s.club_id) && chip("none", "Sem registro", data.summary.find((s) => !s.club_id).n)}
      </div>

      {estimados > 0 && (
        <p style={{ margin: 0, fontSize: 13, color: PT.textMuted }}>
          <Badge tone="yellow">estimado</Badge>{" "}
          {estimados} jogador(es) se cadastraram antes de o Birdify registrar o clube; o clube mostrado é onde jogaram pela primeira vez.
          "Sem registro" = conta antiga que nunca jogou.
        </p>
      )}

      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
        <div style={{ position: "relative", flex: "1 1 240px", maxWidth: 380 }}>
          <LuSearch size={16} color={PT.textMuted} style={{ position: "absolute", left: 12, top: 13 }} aria-hidden />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nome ou e-mail" aria-label="Buscar jogador" style={{ paddingLeft: 36 }} />
        </div>
        <select value={club} onChange={(e) => setClub(e.target.value)} aria-label="Filtrar por clube de cadastro" style={{ ...inputStyle, width: "auto", minWidth: 200 }}>
          <option value="">Todos os clubes</option>
          {data.summary.filter((s) => s.club_id).map((s) => <option key={s.club_id} value={String(s.club_id)}>{s.club_name}</option>)}
          <option value="none">Sem registro</option>
        </select>
        <span style={{ fontSize: 14, color: PT.textSub }}>{data.total} jogador(es)</span>
      </div>

      <Notice kind="err">{error}</Notice>

      {loading ? (
        <Card><span style={{ color: PT.textMuted }}>Carregando…</span></Card>
      ) : data.players.length === 0 ? (
        <Card><span style={{ color: PT.textMuted }}>Nenhum jogador neste filtro.</span></Card>
      ) : isMobile ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {data.players.map((p) => (
            <div key={p.id} style={{ backgroundColor: PT.card, border: `1px solid ${PT.border}`, borderRadius: 12, padding: 14, display: "flex", flexDirection: "column", gap: 8 }}>
              <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                <span style={{ fontWeight: 700, fontSize: 15 }}>{p.name}</span>
                <span style={{ fontSize: 13, color: PT.textMuted, overflow: "hidden", textOverflow: "ellipsis" }}>{p.email}</span>
              </span>
              <ClubTag p={p} />
              <span style={{ fontSize: 13, color: PT.textSub }}>Cadastro {fmtDate(p.created_at)} · {p.last_activity ? `Último jogo ${fmtDate(p.last_activity)}` : "Nunca jogou"}</span>
            </div>
          ))}
        </div>
      ) : (
        <div style={{ backgroundColor: PT.card, border: `1px solid ${PT.border}`, borderRadius: 12, overflow: "hidden" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
            <thead>
              <tr style={{ textAlign: "left", color: PT.textMuted, fontSize: 12, textTransform: "uppercase", letterSpacing: 0.5 }}>
                {["Jogador", "Clube de cadastro", "Cadastrado em", "Último jogo"].map((h) => (
                  <th key={h} style={{ padding: "12px 14px", fontWeight: 700, borderBottom: `1px solid ${PT.border}` }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.players.map((p) => (
                <tr key={p.id} style={{ borderBottom: `1px solid ${PT.border}` }}>
                  <td style={{ padding: "10px 14px" }}>
                    <span style={{ display: "flex", flexDirection: "column" }}>
                      <span style={{ fontWeight: 600 }}>{p.name}</span>
                      <span style={{ fontSize: 13, color: PT.textMuted }}>{p.email}</span>
                    </span>
                  </td>
                  <td style={{ padding: "10px 14px" }}><ClubTag p={p} /></td>
                  <td style={{ padding: "10px 14px", color: PT.textSub }}>{fmtDate(p.created_at)}</td>
                  <td style={{ padding: "10px 14px", color: p.last_activity ? PT.textSub : PT.textMuted }}>{p.last_activity ? fmtDate(p.last_activity) : "Nunca jogou"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!loading && data.players.length < data.total && (
        <div style={{ display: "flex", justifyContent: "center" }}>
          <Btn kind="secondary" onClick={() => load(data.players.length)} disabled={more}>
            {more ? "Carregando..." : `Mostrar mais (${data.total - data.players.length} restantes)`}
          </Btn>
        </div>
      )}
    </Shell>
  );
}
