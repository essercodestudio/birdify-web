// frontend/src/pages/platform/ui.js
// Peças visuais do painel do Super Admin. O painel é do Birdify (não de um
// clube), então usa sempre a mesma paleta escura com o verde da marca — não
// muda conforme o tema do clube do endereço.
import React from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { LuLogOut } from "react-icons/lu";
import { buildTheme } from "../../hooks/useBirdifyTheme";
import { logout } from "../../services/session";
import { getUser } from "../../services/authStorage";

export const PT = buildTheme({ primary_color: "#22c55e" }, "dark");

export const PAY_LABEL = {
  em_dia: "Em dia",
  pendente: "Pendente",
  atrasado: "Atrasado",
  isento: "Isento",
};

export const money = (v) =>
  v == null || v === "" ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export const fmtDate = (d) => {
  if (!d) return "—";
  const s = String(d).slice(0, 10);
  const [y, m, dd] = s.split("-");
  return dd && m && y ? `${dd}/${m}/${y}` : s;
};

export function initials(name) {
  return (name || "").split(" ").filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join("") || "?";
}

export function Shell({ children, maxWidth = 1200 }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const user = getUser();
  return (
    <div style={{ minHeight: "100vh", backgroundColor: PT.bg, color: PT.textMain, fontFamily: PT.font }}>
      <header style={{ position: "sticky", top: 0, zIndex: 50, backgroundColor: PT.sidebar, borderBottom: `1px solid ${PT.card}` }}>
        <div style={{ maxWidth, margin: "0 auto", padding: "0 16px", height: 60, display: "flex", alignItems: "center", gap: 12 }}>
          <button
            type="button"
            onClick={() => navigate("/plataforma")}
            style={{ display: "flex", alignItems: "center", gap: 10, background: "none", border: "none", color: PT.textMain, cursor: "pointer", padding: 0, minHeight: 44 }}
          >
            <span style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: PT.accent, color: PT.accentContrast, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: 15 }}>B</span>
            <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", lineHeight: 1.15 }}>
              <span style={{ fontSize: 15, fontWeight: 700 }}>Birdify</span>
              <span className="pt-brandsub" style={{ fontSize: 12, color: PT.textMuted }}>Super Admin</span>
            </span>
          </button>
          <nav aria-label="Seções da plataforma" style={{ display: "flex", gap: 4, marginLeft: 12 }}>
            {[["/plataforma", "Clubes"], ["/plataforma/jogadores", "Jogadores"]].map(([to, label]) => {
              const active = to === "/plataforma" ? (pathname === to || pathname.startsWith("/plataforma/clube")) : pathname.startsWith(to);
              return (
                <button
                  key={to}
                  type="button"
                  onClick={() => navigate(to)}
                  aria-current={active ? "page" : undefined}
                  style={{ minHeight: 40, padding: "0 12px", borderRadius: 8, border: "none", cursor: "pointer", fontSize: 14, fontWeight: active ? 700 : 500, backgroundColor: active ? PT.card : "transparent", color: active ? PT.textMain : PT.textSub }}
                >
                  {label}
                </button>
              );
            })}
          </nav>
          <span style={{ flexGrow: 1 }} />
          <span className="pt-username" style={{ fontSize: 13, color: PT.textSub, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: 180 }}>{user?.name}</span>
          <button
            type="button"
            onClick={() => logout(navigate)}
            aria-label="Sair da conta"
            title="Sair"
            style={{ width: 44, height: 44, borderRadius: 10, border: `1px solid ${PT.border}`, background: "transparent", color: PT.textSub, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
          >
            <LuLogOut size={18} />
          </button>
        </div>
      </header>
      <style>{`@media (max-width: 560px) { .pt-username, .pt-brandsub { display: none; } }`}</style>
      <main style={{ maxWidth, margin: "0 auto", padding: "20px 16px 48px", boxSizing: "border-box", display: "flex", flexDirection: "column", gap: 16 }}>
        {children}
      </main>
    </div>
  );
}

export function Card({ children, style, title, action }) {
  return (
    <section style={{ backgroundColor: PT.card, border: `1px solid ${PT.border}`, borderRadius: 12, padding: 16, display: "flex", flexDirection: "column", gap: 14, minWidth: 0, ...style }}>
      {(title || action) && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          {title && <h2 style={{ ...PT.text.h3, margin: 0 }}>{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

const BTN = {
  primary: { backgroundColor: PT.accent, color: PT.accentContrast, border: `1px solid ${PT.accent}` },
  secondary: { backgroundColor: "transparent", color: PT.textMain, border: `1px solid ${PT.border}` },
  danger: { backgroundColor: PT.danger, color: "#fff", border: `1px solid ${PT.danger}` },
  ghost: { backgroundColor: "transparent", color: PT.textSub, border: "1px solid transparent" },
};

export function Btn({ kind = "primary", children, disabled, style, icon: Icon, ...rest }) {
  return (
    <button
      type="button"
      disabled={disabled}
      {...rest}
      style={{
        minHeight: 40, padding: "0 16px", borderRadius: 8, fontSize: 14, fontWeight: 600,
        display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8,
        cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.55 : 1, whiteSpace: "nowrap",
        ...BTN[kind], ...style,
      }}
    >
      {Icon && <Icon size={16} aria-hidden />}
      {children}
    </button>
  );
}

// group=true: o conteúdo é um grupo de botões (não um input) — vira <div
// role="group"> pra o rótulo não "grudar" no primeiro botão.
export function Field({ label, hint, children, style, group }) {
  const Tag = group ? "div" : "label";
  return (
    <Tag role={group ? "group" : undefined} aria-label={group ? label : undefined} style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0, ...style }}>
      <span style={{ fontSize: 13, fontWeight: 600, color: PT.textSub }}>{label}</span>
      {children}
      {hint && <span style={{ fontSize: 12, color: PT.textMuted }}>{hint}</span>}
    </Tag>
  );
}

export const inputStyle = {
  minHeight: 42, padding: "0 12px", borderRadius: 8, border: `1px solid ${PT.border}`,
  backgroundColor: PT.surfaceDeep, color: PT.textMain, fontSize: 14, outline: "none",
  boxSizing: "border-box", width: "100%",
};

export function Input(props) {
  return <input {...props} style={{ ...inputStyle, ...props.style }} />;
}

const BADGE = {
  green: { bg: "rgba(74,222,128,0.14)", fg: PT.successText },
  red: { bg: "rgba(248,113,113,0.14)", fg: PT.dangerText },
  yellow: { bg: "rgba(234,179,8,0.16)", fg: PT.goldText },
  gray: { bg: "rgba(148,163,184,0.14)", fg: PT.textSub },
};

export function Badge({ tone = "gray", children }) {
  const t = BADGE[tone];
  return (
    <span style={{ display: "inline-flex", alignItems: "center", height: 24, padding: "0 10px", borderRadius: 999, backgroundColor: t.bg, color: t.fg, fontSize: 12, fontWeight: 700, whiteSpace: "nowrap" }}>
      {children}
    </span>
  );
}

export function payTone(status, overdue) {
  if (overdue || status === "atrasado") return "red";
  if (status === "pendente") return "yellow";
  if (status === "isento") return "gray";
  return "green";
}

export function Segmented({ options, value, onChange, ariaLabel }) {
  return (
    <div role="tablist" aria-label={ariaLabel} style={{ display: "flex", gap: 4, backgroundColor: PT.card, border: `1px solid ${PT.border}`, borderRadius: 10, padding: 4, overflowX: "auto", maxWidth: "100%" }}>
      {options.map((o) => {
        const sel = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={sel}
            onClick={() => onChange(o.value)}
            style={{ minHeight: 36, padding: "0 14px", borderRadius: 7, border: "none", whiteSpace: "nowrap", fontSize: 14, fontWeight: sel ? 600 : 500, cursor: "pointer", backgroundColor: sel ? PT.cardLight : "transparent", color: sel ? PT.textMain : PT.textMuted }}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Notice({ kind = "ok", children }) {
  if (!children) return null;
  const c = kind === "ok" ? BADGE.green : BADGE.red;
  return (
    <div role="status" style={{ backgroundColor: c.bg, color: c.fg, borderRadius: 8, padding: "10px 12px", fontSize: 14, fontWeight: 600 }}>
      {children}
    </div>
  );
}

export const errMsg = (e, fallback = "Não foi possível concluir. Tente de novo.") =>
  e?.response?.data?.error || e?.response?.data?.message || fallback;
