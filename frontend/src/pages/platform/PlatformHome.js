// frontend/src/pages/platform/PlatformHome.js
// Super Admin — visão geral da plataforma e lista de clubes (2026-12-05).
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { LuPlus, LuSearch, LuChevronRight, LuX } from "react-icons/lu";
import api from "../../services/api";
import { useIsMobile } from "../../hooks/useIsMobile";
import { mediaUrl } from "../../services/media";
import {
  PT, Shell, Card, Btn, Field, Input, Badge, Segmented, Notice,
  PAY_LABEL, payTone, money, fmtDate, initials, errMsg,
} from "./ui";

function Kpi({ label, value, tone, onClick }) {
  const color = tone === "red" ? PT.dangerText : tone === "yellow" ? PT.goldText : PT.textMain;
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      type={onClick ? "button" : undefined}
      onClick={onClick}
      style={{ backgroundColor: PT.card, border: `1px solid ${PT.border}`, borderRadius: 12, padding: "14px 16px", display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 4, minWidth: 0, textAlign: "left", color: PT.textMain, cursor: onClick ? "pointer" : "default" }}
    >
      <span style={{ fontSize: 13, color: PT.textMuted }}>{label}{onClick ? " ›" : ""}</span>
      <span style={{ fontSize: 24, fontWeight: 800, color, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{value}</span>
    </Tag>
  );
}

function ClubAvatar({ club, size = 40 }) {
  if (club.logo_url) {
    return <img src={mediaUrl(club.logo_url)} alt="" style={{ width: size, height: size, borderRadius: 10, objectFit: "contain", backgroundColor: "#fff", flexShrink: 0 }} />;
  }
  return (
    <span style={{ width: size, height: size, borderRadius: 10, backgroundColor: club.primary_color || PT.accent, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: 14, flexShrink: 0 }}>
      {initials(club.name)}
    </span>
  );
}

function NewClubForm({ onCreated, onCancel }) {
  const [form, setForm] = useState({ name: "", domain: "", primary_color: "#22c55e" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await api.post("/platform/clubs", { ...form, domain: form.domain.trim().toLowerCase() });
      onCreated(res.data.id);
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card title="Novo clube" action={<Btn kind="ghost" icon={LuX} onClick={onCancel} aria-label="Fechar">Fechar</Btn>}>
      <form onSubmit={submit} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14, alignItems: "end" }}>
        <Field label="Nome do clube">
          <Input value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="Ex.: Cascavel Golf Club" required />
        </Field>
        <Field label="Endereço" hint="Subdomínio do Birdify ou domínio próprio">
          <Input value={form.domain} onChange={(e) => set("domain", e.target.value)} placeholder="cascavel.birdify.com.br" required />
        </Field>
        <Field label="Cor principal">
          <div style={{ display: "flex", gap: 8 }}>
            <input type="color" value={form.primary_color} onChange={(e) => set("primary_color", e.target.value)} aria-label="Escolher cor" style={{ width: 48, height: 42, border: `1px solid ${PT.border}`, borderRadius: 8, background: "none", padding: 2, cursor: "pointer" }} />
            <Input value={form.primary_color} onChange={(e) => set("primary_color", e.target.value)} />
          </div>
        </Field>
        <Btn type="submit" disabled={saving} icon={LuPlus} style={{ minHeight: 42 }}>{saving ? "Criando..." : "Criar clube"}</Btn>
      </form>
      <Notice kind="err">{error}</Notice>
    </Card>
  );
}

export default function PlatformHome() {
  const navigate = useNavigate();
  const isMobile = useIsMobile(900);
  const [overview, setOverview] = useState(null);
  const [clubs, setClubs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState("todos");
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(null);
      const [o, c] = await Promise.all([api.get("/platform/overview"), api.get("/platform/clubs")]);
      setOverview(o.data);
      setClubs(c.data);
    } catch (err) {
      setError(errMsg(err, "Não foi possível carregar a plataforma."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const list = useMemo(() => {
    const term = q.trim().toLowerCase();
    return clubs.filter((c) => {
      if (filter === "bloqueados" && c.status !== "bloqueado") return false;
      if (filter === "inadimplentes" && !c.overdue) return false;
      if (term && !`${c.name} ${c.domain}`.toLowerCase().includes(term)) return false;
      return true;
    });
  }, [clubs, filter, q]);

  const counts = {
    todos: clubs.length,
    inadimplentes: clubs.filter((c) => c.overdue).length,
    bloqueados: clubs.filter((c) => c.status === "bloqueado").length,
  };

  return (
    <Shell>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div>
          <h1 style={{ ...PT.text.h1, margin: 0 }}>Clubes</h1>
          <p style={{ margin: "4px 0 0", fontSize: 14, color: PT.textMuted }}>Acesso, visual e assinatura de cada clube.</p>
        </div>
        {!creating && <Btn icon={LuPlus} onClick={() => setCreating(true)}>Novo clube</Btn>}
      </div>

      {creating && (
        <NewClubForm
          onCancel={() => setCreating(false)}
          onCreated={(id) => navigate(`/plataforma/clube/${id}`)}
        />
      )}

      <Notice kind="err">{error}</Notice>

      {overview && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12 }}>
          <Kpi label="Clubes ativos" value={overview.clubs.ativos} />
          <Kpi label="Bloqueados" value={overview.clubs.bloqueados} tone={overview.clubs.bloqueados ? "yellow" : null} />
          <Kpi label="Inadimplentes" value={overview.inadimplentes} tone={overview.inadimplentes ? "red" : null} />
          <Kpi label="Receita mensal" value={money(overview.mrr)} />
          <Kpi label="Jogadores cadastrados" value={overview.players_total} onClick={() => navigate("/plataforma/jogadores")} />
          <Kpi label="Cadastros em 30 dias" value={overview.players_new_30d} />
          <Kpi label="Ativos em 30 dias" value={overview.players_active_30d} />
          <Kpi label="Treinos em 30 dias" value={overview.trainings_30d} />
        </div>
      )}

      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
        <Segmented
          ariaLabel="Filtrar clubes"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "todos", label: `Todos (${counts.todos})` },
            { value: "inadimplentes", label: `Inadimplentes (${counts.inadimplentes})` },
            { value: "bloqueados", label: `Bloqueados (${counts.bloqueados})` },
          ]}
        />
        <div style={{ position: "relative", flex: "1 1 220px", maxWidth: 360 }}>
          <LuSearch size={16} color={PT.textMuted} style={{ position: "absolute", left: 12, top: 13 }} aria-hidden />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nome ou endereço" aria-label="Buscar clube" style={{ paddingLeft: 36 }} />
        </div>
      </div>

      {loading ? (
        <Card><span style={{ color: PT.textMuted }}>Carregando…</span></Card>
      ) : list.length === 0 ? (
        <Card><span style={{ color: PT.textMuted }}>Nenhum clube neste filtro.</span></Card>
      ) : isMobile ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {list.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => navigate(`/plataforma/clube/${c.id}`)}
              style={{ textAlign: "left", backgroundColor: PT.card, border: `1px solid ${PT.border}`, borderRadius: 12, padding: 14, color: PT.textMain, cursor: "pointer", display: "flex", flexDirection: "column", gap: 10 }}
            >
              <span style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
                <ClubAvatar club={c} />
                <span style={{ display: "flex", flexDirection: "column", minWidth: 0, flexGrow: 1 }}>
                  <span style={{ fontSize: 15, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.name}</span>
                  <span style={{ fontSize: 13, color: PT.textMuted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.domain}</span>
                </span>
                <LuChevronRight size={18} color={PT.textMuted} aria-hidden />
              </span>
              <span style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <Badge tone={c.status === "bloqueado" ? "red" : "green"}>{c.status === "bloqueado" ? "Bloqueado" : "Ativo"}</Badge>
                <Badge tone={payTone(c.payment_status, c.overdue)}>{c.overdue ? "Inadimplente" : PAY_LABEL[c.payment_status] || "Em dia"}</Badge>
              </span>
              <span style={{ fontSize: 13, color: PT.textSub }}>
                {c.signups} cadastros · {c.players} jogaram · {c.trainings_30d} treinos em 30 dias · {money(c.monthly_price)}/mês
              </span>
            </button>
          ))}
        </div>
      ) : (
        <div style={{ backgroundColor: PT.card, border: `1px solid ${PT.border}`, borderRadius: 12, overflow: "hidden" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
            <thead>
              <tr style={{ textAlign: "left", color: PT.textMuted, fontSize: 12, textTransform: "uppercase", letterSpacing: 0.5 }}>
                {["Clube", "Acesso", "Pagamento", "Vencimento", "Mensal", "Cadastros", "Jogaram", "Treinos 30d", "Torneios", ""].map((h) => (
                  <th key={h} style={{ padding: "12px 14px", fontWeight: 700, borderBottom: `1px solid ${PT.border}` }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {list.map((c) => (
                <tr
                  key={c.id}
                  className="pt-row"
                  onClick={() => navigate(`/plataforma/clube/${c.id}`)}
                  style={{ cursor: "pointer", borderBottom: `1px solid ${PT.border}` }}
                >
                  <td style={{ padding: "12px 14px" }}>
                    <span style={{ display: "flex", alignItems: "center", gap: 12 }}>
                      <ClubAvatar club={c} size={36} />
                      <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                        <span style={{ fontWeight: 700 }}>{c.name}</span>
                        <span style={{ fontSize: 13, color: PT.textMuted }}>{c.domain}</span>
                      </span>
                    </span>
                  </td>
                  <td style={{ padding: "12px 14px" }}><Badge tone={c.status === "bloqueado" ? "red" : "green"}>{c.status === "bloqueado" ? "Bloqueado" : "Ativo"}</Badge></td>
                  <td style={{ padding: "12px 14px" }}><Badge tone={payTone(c.payment_status, c.overdue)}>{c.overdue ? "Inadimplente" : PAY_LABEL[c.payment_status] || "Em dia"}</Badge></td>
                  <td style={{ padding: "12px 14px", color: c.overdue ? PT.dangerText : PT.textSub }}>{fmtDate(c.next_due_date)}</td>
                  <td style={{ padding: "12px 14px", color: PT.textSub }}>{money(c.monthly_price)}</td>
                  <td style={{ padding: "12px 14px" }}>
                    <button type="button" onClick={(e) => { e.stopPropagation(); navigate(`/plataforma/jogadores?clube=${c.id}`); }} style={{ background: "none", border: "none", color: PT.accentText, fontSize: 14, fontWeight: 700, cursor: "pointer", padding: "8px 4px", minHeight: 36 }}>
                      {c.signups}
                    </button>
                  </td>
                  <td style={{ padding: "12px 14px" }}>{c.players}</td>
                  <td style={{ padding: "12px 14px" }}>{c.trainings_30d}</td>
                  <td style={{ padding: "12px 14px" }}>{c.tournaments}</td>
                  <td style={{ padding: "12px 14px", textAlign: "right" }}><LuChevronRight size={18} color={PT.textMuted} aria-hidden /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <style>{`.pt-row:hover { background-color: ${PT.cardLight}55; }`}</style>
        </div>
      )}
    </Shell>
  );
}
