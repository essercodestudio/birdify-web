// frontend/src/pages/platform/PlatformClub.js
// Super Admin — detalhe de um clube (2026-12-05): resumo, identidade visual
// com prévia ao vivo, bloqueio com mensagem, administradores, assinatura e
// histórico de ações.
import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { LuExternalLink, LuLock, LuLockOpen, LuTrash2, LuUpload, LuX, LuTrophy, LuFlag, LuChartColumn, LuEllipsis } from "react-icons/lu";
import api from "../../services/api";
import { ThemeContext } from "../../App";
import { useBirdifyTheme } from "../../hooks/useBirdifyTheme";
import { mediaUrl } from "../../services/media";
import BackButton from "../../components/BackButton";
import {
  PT, Shell, Card, Btn, Field, Input, Badge, Segmented, Notice, inputStyle,
  PAY_LABEL, payTone, money, fmtDate, initials, errMsg,
} from "./ui";

const TABS = [
  { value: "resumo", label: "Resumo" },
  { value: "visual", label: "Visual" },
  { value: "acesso", label: "Acesso" },
  { value: "admins", label: "Administradores" },
  { value: "assinatura", label: "Assinatura" },
  { value: "historico", label: "Histórico" },
];

const PRESETS = ["#22c55e", "#16a34a", "#0ea5e9", "#2563eb", "#7c3aed", "#db2777", "#dc2626", "#ea580c", "#ca8a04", "#0f766e"];

const ACTION_LABEL = {
  "club.create": "Clube criado",
  "club.update": "Dados ou visual alterados",
  "club.block": "Clube bloqueado",
  "club.unblock": "Clube liberado",
  "admin.add": "Administrador adicionado",
  "admin.remove": "Administrador removido",
  "billing.update": "Assinatura alterada",
  "payment.add": "Pagamento lançado",
  "payment.delete": "Pagamento removido",
};

const DEFAULT_BLOCK_MSG = "Identificamos uma pendência no pagamento da mensalidade do Birdify. Para liberar o acesso, a administração do clube precisa entrar em contato com a equipe Birdify.";

// ─── Prévia: um celular com a home do jogador usando o tema em edição ───────
function PreviewScreen() {
  const t = useBirdifyTheme();
  const club = React.useContext(ThemeContext);
  const cell = (v, kind) => {
    const map = {
      birdie: { bg: "rgba(74,222,128,0.18)", fg: t.successText, bd: t.successText },
      par: { bg: "transparent", fg: t.textSub, bd: t.border },
      bogey: { bg: "rgba(239,68,68,0.15)", fg: t.dangerText, bd: t.danger },
    }[kind];
    return (
      <span style={{ flex: 1, textAlign: "center", padding: "4px 0", borderRadius: 6, border: `1px solid ${map.bd}`, backgroundColor: map.bg, color: map.fg, fontWeight: 800, fontSize: 14 }}>{v}</span>
    );
  };
  return (
    <div style={{ width: 260, height: 500, borderRadius: 28, border: `6px solid ${PT.sidebar}`, backgroundColor: t.bg, color: t.textMain, fontFamily: t.font, overflow: "hidden", display: "flex", flexDirection: "column", boxShadow: "0 12px 32px rgba(0,0,0,0.45)" }}>
      <div style={{ padding: "16px 14px 10px", display: "flex", alignItems: "center", gap: 10 }}>
        {club?.logo_url ? (
          <img src={mediaUrl(club.logo_url)} alt="" style={{ height: 30, maxWidth: 90, objectFit: "contain" }} />
        ) : (
          <span style={{ width: 30, height: 30, borderRadius: 8, backgroundColor: t.accent, color: t.accentContrast, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: 12 }}>{initials(club?.name)}</span>
        )}
        <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
          <span style={{ fontSize: 12, color: t.textMuted }}>Olá, Jogador</span>
          <span style={{ fontSize: 14, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{club?.name || "Clube"}</span>
        </span>
      </div>
      <div style={{ padding: "0 14px", display: "flex", flexDirection: "column", gap: 10, flexGrow: 1 }}>
        <div style={{ backgroundColor: t.card, border: `1px solid ${t.border}`, borderRadius: 14, padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
          <span style={{ fontSize: 11, fontWeight: 700, color: t.accentText, textTransform: "uppercase", letterSpacing: 0.8 }}>Treino do dia</span>
          <span style={{ fontSize: 14, fontWeight: 700 }}>Jogue com amigos e entre no ranking</span>
          <span style={{ minHeight: 36, borderRadius: 9, backgroundColor: t.accent, color: t.accentContrast, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 700 }}>Começar treino</span>
        </div>
        <div style={{ backgroundColor: t.card, border: `1px solid ${t.border}`, borderRadius: 14, padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
          <span style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
            <span style={{ fontWeight: 700 }}>1. Ana Souza</span>
            <span style={{ fontWeight: 800, color: t.successText }}>-2</span>
          </span>
          <span style={{ display: "flex", gap: 4 }}>{cell(3, "birdie")}{cell(4, "par")}{cell(6, "bogey")}{cell(3, "birdie")}</span>
          <span style={{ fontSize: 12, color: t.textMuted }}>Buracos 1 a 4 · Par 4</span>
        </div>
      </div>
      <div style={{ display: "flex", justifyContent: "space-around", borderTop: `1px solid ${t.border}`, backgroundColor: t.card, padding: "8px 0 10px" }}>
        {[[LuFlag, "Início", true], [LuTrophy, "Torneios"], [LuChartColumn, "Rankings"], [LuEllipsis, "Mais"]].map(([Icon, l, on]) => (
          <span key={l} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2, fontSize: 10, fontWeight: 600, color: on ? t.accentText : t.textMuted }}>
            <Icon size={18} aria-hidden />{l}
          </span>
        ))}
      </div>
    </div>
  );
}

function Preview({ draft }) {
  const modes = draft.theme_mode === "auto" ? ["dark", "light"] : [draft.theme_mode || "dark"];
  return (
    <div style={{ display: "flex", gap: 16, flexWrap: "wrap", justifyContent: "center" }}>
      {modes.map((m) => (
        <div key={m} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
          <ThemeContext.Provider value={{ ...draft, theme_mode: m }}>
            <PreviewScreen />
          </ThemeContext.Provider>
          {modes.length > 1 && <span style={{ fontSize: 12, color: PT.textMuted }}>{m === "dark" ? "Celular no modo escuro" : "Celular no modo claro"}</span>}
        </div>
      ))}
    </div>
  );
}

function ColorField({ label, hint, value, onChange, allowEmpty, presets }) {
  return (
    <Field group label={label} hint={hint}>
      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <input type="color" value={value || "#000000"} onChange={(e) => onChange(e.target.value)} aria-label={`Escolher ${label.toLowerCase()}`} style={{ width: 48, height: 42, border: `1px solid ${PT.border}`, borderRadius: 8, background: "none", padding: 2, cursor: "pointer", flexShrink: 0 }} />
        <Input value={value || ""} onChange={(e) => onChange(e.target.value)} placeholder={allowEmpty ? "Padrão" : "#RRGGBB"} />
        {allowEmpty && value && <Btn kind="ghost" onClick={() => onChange("")} aria-label="Usar padrão" style={{ padding: "0 10px" }}>Padrão</Btn>}
      </div>
      {presets && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
          {presets.map((c) => (
            <button key={c} type="button" onClick={() => onChange(c)} aria-label={`Cor ${c}`} title={c} style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: c, border: value === c ? `3px solid ${PT.textMain}` : `1px solid ${PT.border}`, cursor: "pointer" }} />
          ))}
        </div>
      )}
    </Field>
  );
}

function ImageField({ label, hint, value, onChange }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const upload = async (file) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("logo", file);
      const res = await api.post("/platform/upload", fd, { headers: { "Content-Type": "multipart/form-data" } });
      onChange(res.data.url);
    } catch (e) {
      setError(errMsg(e, "Falha no envio da imagem."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Field group label={label} hint={hint}>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <span style={{ width: 64, height: 64, borderRadius: 10, border: `1px dashed ${PT.border}`, backgroundColor: value ? "#fff" : PT.surfaceDeep, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", flexShrink: 0 }}>
          {value ? <img src={mediaUrl(value)} alt="" style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} /> : <span style={{ fontSize: 12, color: PT.textMuted }}>Sem</span>}
        </span>
        <span style={{ position: "relative", display: "inline-flex" }}>
          <Btn kind="secondary" icon={LuUpload} disabled={busy}>{busy ? "Enviando..." : value ? "Trocar" : "Enviar imagem"}</Btn>
          <input type="file" accept="image/*" disabled={busy} onChange={(e) => upload(e.target.files?.[0])} aria-label={`Enviar ${label.toLowerCase()}`} style={{ position: "absolute", inset: 0, opacity: 0, cursor: "pointer" }} />
        </span>
        {value && <Btn kind="ghost" icon={LuX} onClick={() => onChange("")}>Remover</Btn>}
      </div>
      {error && <span style={{ fontSize: 13, color: PT.dangerText }}>{error}</span>}
    </Field>
  );
}

// ─── Abas ───────────────────────────────────────────────────────────────────
function VisualTab({ club, onSaved }) {
  const initial = {
    name: club.name || "",
    domain: club.domain || "",
    theme_mode: club.theme_mode || "dark",
    primary_color: club.primary_color || "#22c55e",
    secondary_color: club.secondary_color || "",
    background_color: club.background_color || "",
    logo_url: club.logo_url || "",
    favicon_url: club.favicon_url || "",
  };
  const [draft, setDraft] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);
  const set = (k, v) => { setDraft((d) => ({ ...d, [k]: v })); setMsg(null); };
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const hexOk = (v) => v === "" || /^#[0-9a-fA-F]{6}$/.test(v);
  const valid = /^#[0-9a-fA-F]{6}$/.test(draft.primary_color) && hexOk(draft.secondary_color) && hexOk(draft.background_color);

  const save = async () => {
    setSaving(true);
    setMsg(null);
    try {
      await api.put(`/platform/clubs/${club.id}`, draft);
      setMsg({ kind: "ok", text: "Publicado. Os jogadores veem o novo visual ao abrir o app." });
      onSaved();
    } catch (e) {
      setMsg({ kind: "err", text: errMsg(e) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 380px), 1fr))", gap: 16, alignItems: "start" }}>
      <Card title="Identidade do clube">
        <Field label="Nome do clube"><Input value={draft.name} onChange={(e) => set("name", e.target.value)} /></Field>
        <Field label="Endereço" hint="Mudar o endereço exige DNS e certificado novos na VPS.">
          <Input value={draft.domain} onChange={(e) => set("domain", e.target.value.toLowerCase())} />
        </Field>
        <Field group label="Tema" hint="Automático segue o modo claro/escuro do celular de cada jogador.">
          <Segmented
            ariaLabel="Tema"
            value={draft.theme_mode}
            onChange={(v) => set("theme_mode", v)}
            options={[{ value: "dark", label: "Escuro" }, { value: "light", label: "Claro" }, { value: "auto", label: "Automático" }]}
          />
        </Field>
        <ColorField label="Cor principal" hint="Botões, destaques e menu ativo." value={draft.primary_color} onChange={(v) => set("primary_color", v)} presets={PRESETS} />
        <ColorField label="Cor secundária" hint="Opcional. Reservada para detalhes da marca." value={draft.secondary_color} onChange={(v) => set("secondary_color", v)} allowEmpty />
        <ColorField label="Cor de fundo (tema escuro)" hint="Opcional. Um tom escuro da marca; no tema claro o fundo é sempre claro." value={draft.background_color} onChange={(v) => set("background_color", v)} allowEmpty />
        <ImageField label="Logo" hint="PNG com fundo transparente fica melhor." value={draft.logo_url} onChange={(v) => set("logo_url", v)} />
        <ImageField label="Ícone da aba (favicon)" hint="Opcional. Sem ele, usa a logo." value={draft.favicon_url} onChange={(v) => set("favicon_url", v)} />
        <Notice kind={msg?.kind}>{msg?.text}</Notice>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <Btn onClick={save} disabled={!dirty || !valid || saving}>{saving ? "Publicando..." : "Publicar alterações"}</Btn>
          <Btn kind="secondary" onClick={() => { setDraft(initial); setMsg(null); }} disabled={!dirty || saving}>Descartar</Btn>
        </div>
        {!valid && <span style={{ fontSize: 13, color: PT.dangerText }}>Confira as cores: use o formato #RRGGBB.</span>}
      </Card>
      <Card title="Prévia" action={dirty ? <Badge tone="yellow">Não publicado</Badge> : <Badge tone="green">Publicado</Badge>}>
        <Preview draft={valid ? draft : initial} />
      </Card>
    </div>
  );
}

function AccessTab({ club, onSaved }) {
  const blocked = club.status === "bloqueado";
  const [message, setMessage] = useState(club.block_message || DEFAULT_BLOCK_MSG);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const run = async (fn, okText) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      setMsg({ kind: "ok", text: okText });
      onSaved();
    } catch (e) {
      setMsg({ kind: "err", text: errMsg(e) });
    } finally {
      setBusy(false);
    }
  };

  const block = () => {
    if (!blocked && !window.confirm(`Bloquear ${club.name}? Jogadores e administradores do clube deixam de acessar até você liberar.`)) return;
    run(() => api.post(`/platform/clubs/${club.id}/block`, { message }), blocked ? "Mensagem atualizada." : "Clube bloqueado.");
  };
  const unblock = () => run(() => api.post(`/platform/clubs/${club.id}/unblock`), "Acesso liberado.");

  if (club.is_default) {
    return <Card title="Acesso"><span style={{ color: PT.textSub }}>Este é o clube padrão do Birdify (domínio principal) e não pode ser bloqueado.</span></Card>;
  }

  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 380px), 1fr))", gap: 16, alignItems: "start" }}>
      <Card title="Acesso ao sistema" action={<Badge tone={blocked ? "red" : "green"}>{blocked ? "Bloqueado" : "Ativo"}</Badge>}>
        <p style={{ margin: 0, fontSize: 14, color: PT.textSub }}>
          {blocked
            ? "O clube está bloqueado. Ninguém do clube consegue usar o app; todos veem a mensagem abaixo. Os dados continuam guardados."
            : "Ao bloquear, o sistema continua rodando, mas jogadores e administradores do clube só veem a mensagem abaixo até você liberar."}
        </p>
        <Field label="Mensagem exibida" hint={`${message.length}/500`}>
          <textarea value={message} onChange={(e) => setMessage(e.target.value.slice(0, 500))} rows={5} style={{ ...inputStyle, padding: 12, minHeight: 120, resize: "vertical", fontFamily: "inherit", lineHeight: 1.5 }} />
        </Field>
        <Notice kind={msg?.kind}>{msg?.text}</Notice>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          {blocked ? (
            <>
              <Btn icon={LuLockOpen} onClick={unblock} disabled={busy}>Liberar acesso</Btn>
              <Btn kind="secondary" onClick={block} disabled={busy || message.trim().length < 5}>Salvar mensagem</Btn>
            </>
          ) : (
            <Btn kind="danger" icon={LuLock} onClick={block} disabled={busy || message.trim().length < 5}>Bloquear clube</Btn>
          )}
        </div>
      </Card>
      <Card title="Como o clube vai ver">
        <div style={{ backgroundColor: PT.surfaceDeep, borderRadius: 12, padding: 20, display: "flex", flexDirection: "column", alignItems: "center", gap: 10, textAlign: "center" }}>
          <span style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: PT.cardLight, display: "flex", alignItems: "center", justifyContent: "center" }}><LuLock size={20} aria-hidden /></span>
          <strong style={{ fontSize: 17 }}>Acesso suspenso</strong>
          <span style={{ fontSize: 14, color: PT.textSub, whiteSpace: "pre-line" }}>{message}</span>
        </div>
      </Card>
    </div>
  );
}

function AdminsTab({ club, admins, onSaved }) {
  const [form, setForm] = useState({ email: "", name: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const add = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const res = await api.post(`/platform/clubs/${club.id}/admins`, form);
      setMsg({ kind: "ok", text: res.data.message });
      setForm({ email: "", name: "", password: "" });
      onSaved();
    } catch (err) {
      setMsg({ kind: "err", text: errMsg(err) });
    } finally {
      setBusy(false);
    }
  };
  const remove = async (a) => {
    if (!window.confirm(`Tirar ${a.name} da administração de ${club.name}? A conta continua existindo.`)) return;
    try {
      await api.delete(`/platform/clubs/${club.id}/admins/${a.id}`);
      onSaved();
    } catch (err) {
      setMsg({ kind: "err", text: errMsg(err) });
    }
  };

  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 380px), 1fr))", gap: 16, alignItems: "start" }}>
      <Card title={`Administradores (${admins.length})`}>
        {admins.length === 0 && <span style={{ color: PT.textMuted, fontSize: 14 }}>Nenhum administrador. Adicione o primeiro ao lado.</span>}
        {admins.map((a) => (
          <div key={a.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "8px 0", borderTop: `1px solid ${PT.border}` }}>
            <span style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: PT.cardLight, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 700, flexShrink: 0 }}>{initials(a.name)}</span>
            <span style={{ display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0 }}>
              <span style={{ fontWeight: 600 }}>{a.name}</span>
              <span style={{ fontSize: 13, color: PT.textMuted, overflow: "hidden", textOverflow: "ellipsis" }}>{a.email}</span>
            </span>
            <Btn kind="ghost" icon={LuTrash2} onClick={() => remove(a)} aria-label={`Remover ${a.name}`} style={{ color: PT.dangerText }}>Remover</Btn>
          </div>
        ))}
      </Card>
      <Card title="Adicionar administrador">
        <form onSubmit={add} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <Field label="E-mail" hint="Se já existe uma conta de administrador com esse e-mail, ela é só vinculada.">
            <Input type="email" value={form.email} onChange={(e) => set("email", e.target.value)} required />
          </Field>
          <Field label="Nome (conta nova)"><Input value={form.name} onChange={(e) => set("name", e.target.value)} /></Field>
          <Field label="Senha inicial (conta nova)" hint="Mínimo 8 caracteres. Passe para o administrador trocar depois.">
            <Input type="text" value={form.password} onChange={(e) => set("password", e.target.value)} autoComplete="new-password" />
          </Field>
          <Notice kind={msg?.kind}>{msg?.text}</Notice>
          <Btn type="submit" disabled={busy}>{busy ? "Salvando..." : "Adicionar"}</Btn>
          <span style={{ fontSize: 12, color: PT.textMuted }}>Contas de jogador não podem virar administrador: admin não marca jogo.</span>
        </form>
      </Card>
    </div>
  );
}

function BillingTab({ club, billing, payments, onSaved }) {
  const today = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    plan_name: billing?.plan_name || "",
    monthly_price: billing?.monthly_price ?? "",
    contracted_at: billing?.contracted_at ? String(billing.contracted_at).slice(0, 10) : "",
    next_due_date: billing?.next_due_date ? String(billing.next_due_date).slice(0, 10) : "",
    payment_status: billing?.payment_status || "em_dia",
    notes: billing?.notes || "",
  });
  const [pay, setPay] = useState({ reference_month: today.slice(0, 7), amount: billing?.monthly_price ?? "", paid_at: today, method: "PIX", notes: "", advance_due: true });
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const setP = (k, v) => setPay((f) => ({ ...f, [k]: v }));

  const call = async (fn, ok) => {
    setBusy(true);
    setMsg(null);
    try { await fn(); setMsg({ kind: "ok", text: ok }); onSaved(); }
    catch (e) { setMsg({ kind: "err", text: errMsg(e) }); }
    finally { setBusy(false); }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <Notice kind={msg?.kind}>{msg?.text}</Notice>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 380px), 1fr))", gap: 16, alignItems: "start" }}>
        <Card title="Assinatura" action={<Badge tone={payTone(billing?.payment_status, billing?.overdue)}>{billing?.overdue ? "Inadimplente" : PAY_LABEL[billing?.payment_status] || "Em dia"}</Badge>}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 14 }}>
            <Field label="Plano"><Input value={form.plan_name} onChange={(e) => set("plan_name", e.target.value)} placeholder="Ex.: Pro" /></Field>
            <Field label="Valor mensal (R$)"><Input type="number" min="0" step="0.01" value={form.monthly_price} onChange={(e) => set("monthly_price", e.target.value)} /></Field>
            <Field label="Contratado em"><Input type="date" value={form.contracted_at} onChange={(e) => set("contracted_at", e.target.value)} /></Field>
            <Field label="Próximo vencimento"><Input type="date" value={form.next_due_date} onChange={(e) => set("next_due_date", e.target.value)} /></Field>
            <Field label="Status do pagamento">
              <select value={form.payment_status} onChange={(e) => set("payment_status", e.target.value)} style={inputStyle}>
                {Object.entries(PAY_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Observações"><textarea value={form.notes} onChange={(e) => set("notes", e.target.value)} rows={3} style={{ ...inputStyle, padding: 12, resize: "vertical", fontFamily: "inherit" }} /></Field>
          <span style={{ fontSize: 12, color: PT.textMuted }}>Inadimplente = status "Atrasado" ou vencimento já passou (exceto isento). Bloquear é sempre manual, na aba Acesso.</span>
          <div><Btn disabled={busy} onClick={() => call(() => api.put(`/platform/clubs/${club.id}/billing`, form), "Assinatura salva.")}>Salvar assinatura</Btn></div>
        </Card>
        <Card title="Lançar pagamento">
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 14 }}>
            <Field label="Mês de referência"><Input type="month" value={pay.reference_month} onChange={(e) => setP("reference_month", e.target.value)} /></Field>
            <Field label="Valor (R$)"><Input type="number" min="0" step="0.01" value={pay.amount} onChange={(e) => setP("amount", e.target.value)} /></Field>
            <Field label="Pago em"><Input type="date" value={pay.paid_at} onChange={(e) => setP("paid_at", e.target.value)} /></Field>
            <Field label="Forma"><Input value={pay.method} onChange={(e) => setP("method", e.target.value)} placeholder="PIX, boleto…" /></Field>
          </div>
          <Field label="Observação"><Input value={pay.notes} onChange={(e) => setP("notes", e.target.value)} /></Field>
          <label style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 14, color: PT.textSub, minHeight: 44, cursor: "pointer" }}>
            <input type="checkbox" checked={pay.advance_due} onChange={(e) => setP("advance_due", e.target.checked)} style={{ width: 20, height: 20 }} />
            Marcar "Em dia" e avançar o vencimento em 1 mês
          </label>
          <div><Btn disabled={busy} onClick={() => call(() => api.post(`/platform/clubs/${club.id}/payments`, pay), "Pagamento lançado.")}>Lançar pagamento</Btn></div>
        </Card>
      </div>
      <Card title={`Histórico de pagamentos (${payments.length})`}>
        {payments.length === 0 ? (
          <span style={{ color: PT.textMuted, fontSize: 14 }}>Nenhum pagamento lançado.</span>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14, minWidth: 520 }}>
              <thead>
                <tr style={{ textAlign: "left", color: PT.textMuted, fontSize: 12, textTransform: "uppercase" }}>
                  {["Referência", "Valor", "Pago em", "Forma", "Observação", ""].map((h) => <th key={h} style={{ padding: "8px 10px", borderBottom: `1px solid ${PT.border}` }}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.id} style={{ borderBottom: `1px solid ${PT.border}` }}>
                    <td style={{ padding: "8px 10px" }}>{p.reference_month}</td>
                    <td style={{ padding: "8px 10px" }}>{money(p.amount)}</td>
                    <td style={{ padding: "8px 10px" }}>{fmtDate(p.paid_at)}</td>
                    <td style={{ padding: "8px 10px", color: PT.textSub }}>{p.method || "—"}</td>
                    <td style={{ padding: "8px 10px", color: PT.textSub }}>{p.notes || "—"}</td>
                    <td style={{ padding: "8px 10px", textAlign: "right" }}>
                      <Btn kind="ghost" icon={LuTrash2} aria-label="Remover pagamento" style={{ color: PT.dangerText }}
                        onClick={() => window.confirm("Remover este pagamento do histórico?") && call(() => api.delete(`/platform/clubs/${club.id}/payments/${p.id}`), "Pagamento removido.")}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

function HistoryTab({ log }) {
  return (
    <Card title="Histórico de ações">
      {log.length === 0 && <span style={{ color: PT.textMuted, fontSize: 14 }}>Nenhuma ação registrada.</span>}
      {log.map((l) => (
        <div key={l.id} style={{ display: "flex", gap: 12, padding: "10px 0", borderTop: `1px solid ${PT.border}`, flexWrap: "wrap" }}>
          <span style={{ fontSize: 13, color: PT.textMuted, minWidth: 130 }}>{new Date(l.created_at).toLocaleString("pt-BR")}</span>
          <span style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0, flex: 1 }}>
            <span style={{ fontWeight: 600 }}>{ACTION_LABEL[l.action] || l.action}</span>
            <span style={{ fontSize: 13, color: PT.textSub }}>por {l.user_name || "—"}</span>
          </span>
        </div>
      ))}
    </Card>
  );
}

function SummaryTab({ data, setTab }) {
  const { club, billing, admins, players } = data;
  const item = (label, value, extra) => (
    <div style={{ display: "flex", flexDirection: "column", gap: 4, backgroundColor: PT.surfaceDeep, borderRadius: 10, padding: 14 }}>
      <span style={{ fontSize: 13, color: PT.textMuted }}>{label}</span>
      <span style={{ fontSize: 18, fontWeight: 700 }}>{value}</span>
      {extra}
    </div>
  );
  return (
    <Card title="Resumo">
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12 }}>
        {item("Acesso", club.status === "bloqueado" ? "Bloqueado" : "Ativo")}
        {item("Pagamento", billing?.overdue ? "Inadimplente" : PAY_LABEL[billing?.payment_status] || "Em dia")}
        {item("Plano", billing?.plan_name || "—", <span style={{ fontSize: 13, color: PT.textSub }}>{money(billing?.monthly_price)}/mês</span>)}
        {item("Vencimento", fmtDate(billing?.next_due_date))}
        {item("Jogadores", players)}
        {item("Administradores", admins.length)}
      </div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <Btn kind="secondary" onClick={() => setTab("visual")}>Mudar visual</Btn>
        <Btn kind="secondary" onClick={() => setTab("assinatura")}>Lançar pagamento</Btn>
        {!club.is_default && (club.status === "bloqueado"
          ? <Btn kind="secondary" icon={LuLockOpen} onClick={() => setTab("acesso")}>Liberar acesso</Btn>
          : <Btn kind="secondary" icon={LuLock} onClick={() => setTab("acesso")}>Bloquear clube</Btn>)}
      </div>
    </Card>
  );
}

export default function PlatformClub() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState("resumo");

  const load = useCallback(async () => {
    try {
      setError(null);
      const res = await api.get(`/platform/clubs/${id}`);
      setData(res.data);
    } catch (e) {
      setError(errMsg(e, "Não foi possível carregar o clube."));
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);
  const reload = load;

  const club = data?.club;
  return (
    <Shell>
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <BackButton fallback="/plataforma" />
        <div style={{ display: "flex", flexDirection: "column", minWidth: 0, flex: 1 }}>
          <h1 style={{ ...PT.text.h1, margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{club?.name || "Clube"}</h1>
          {club && (
            <a href={`https://${club.domain}`} target="_blank" rel="noopener noreferrer" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 14, color: PT.accentText, textDecoration: "none", minHeight: 32 }}>
              {club.domain} <LuExternalLink size={14} aria-hidden />
            </a>
          )}
        </div>
        {club && (
          <span style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <Badge tone={club.status === "bloqueado" ? "red" : "green"}>{club.status === "bloqueado" ? "Bloqueado" : "Ativo"}</Badge>
            <Badge tone={payTone(data.billing?.payment_status, data.billing?.overdue)}>{data.billing?.overdue ? "Inadimplente" : PAY_LABEL[data.billing?.payment_status] || "Em dia"}</Badge>
          </span>
        )}
      </div>

      <Notice kind="err">{error}</Notice>

      {data && (
        <>
          <Segmented ariaLabel="Seções do clube" options={TABS} value={tab} onChange={setTab} />
          {tab === "resumo" && <SummaryTab data={data} setTab={setTab} />}
          {tab === "visual" && <VisualTab club={club} onSaved={reload} />}
          {tab === "acesso" && <AccessTab club={club} onSaved={reload} />}
          {tab === "admins" && <AdminsTab club={club} admins={data.admins} onSaved={reload} />}
          {tab === "assinatura" && <BillingTab club={club} billing={data.billing} payments={data.payments} onSaved={reload} />}
          {tab === "historico" && <HistoryTab log={data.log} />}
        </>
      )}
    </Shell>
  );
}
