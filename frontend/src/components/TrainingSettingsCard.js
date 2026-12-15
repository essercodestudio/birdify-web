// frontend/src/components/TrainingSettingsCard.js
// Configuração do treino do dia (2026-12-15), no topo de /admin/treinos.
// O admin liga/desliga o pedido de handicap e escolhe as abas do ranking do
// dia. Cada toque salva na hora (otimista; volta atrás se o servidor recusar).
import React, { useEffect, useState } from "react";
import api from "../services/api";
import { useBirdifyTheme } from "../hooks/useBirdifyTheme";
import { LuSlidersHorizontal, LuCheck, LuLoaderCircle, LuCircleCheck, LuCircleAlert } from "react-icons/lu";

// Nome curto do chip. A chave é o nome exato da aba no ranking.
const SHORT = {
  ABSOLUTO: "Geral",
  Masculino: "Masculino",
  Feminino: "Feminino",
  "Masculino Gross (M0)": "M0 · Gross",
  "Masculino Net (M1) - 0 a 8.5": "M1 · 0 a 8.5",
  "Masculino Net (M2) - 8.6 a 14.0": "M2 · 8.6 a 14.0",
  "Masculino Net (M3) - 14.1 a 22.1": "M3 · 14.1 a 22.1",
  "Masculino Net (M4) - 22.2 a 36.4": "M4 · 22.2 a 36.4",
  "Feminino Gross (F0)": "F0 · Gross",
  "Feminino Net (F1) - 0 a 16.1": "F1 · 0 a 16.1",
  "Feminino Net (F2) - 16.1 a 23.7": "F2 · 16.1 a 23.7",
  "Feminino Net (F3) - 23.8 a 36.4": "F3 · 23.8 a 36.4",
};

const GROUPS = [
  { label: "Geral e por gênero (não usam handicap)", test: (k) => k === "ABSOLUTO" || k === "Masculino" || k === "Feminino" },
  { label: "Categorias masculinas", test: (k) => /\(M[0-4]\)/.test(k) },
  { label: "Categorias femininas", test: (k) => /\(F[0-3]\)/.test(k) },
];

export default function TrainingSettingsCard() {
  const theme = useBirdifyTheme();
  const [askHandicap, setAskHandicap] = useState(true);
  const [categories, setCategories] = useState([]);
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [state, setState] = useState("idle"); // idle | saving | saved | error
  const [message, setMessage] = useState("");

  useEffect(() => {
    let alive = true;
    api.get("/admin/training-settings")
      .then((res) => {
        if (!alive) return;
        setAskHandicap(res.data.ask_handicap);
        setCategories(res.data.categories || []);
        setOptions(res.data.options || []);
      })
      .catch(() => { if (alive) { setState("error"); setMessage("Não foi possível carregar a configuração."); } })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  const needsHc = (key) => options.find((o) => o.key === key)?.needs_handicap;
  // Abas que o jogador realmente vê (Net some sem handicap).
  const visible = categories.filter((c) => askHandicap || !needsHc(c));

  const save = async (patch, rollback) => {
    setState("saving");
    setMessage("");
    try {
      await api.put("/admin/training-settings", patch);
      setState("saved");
    } catch (e) {
      rollback();
      setState("error");
      setMessage(e.response?.data?.error || "Não foi possível salvar. Tente de novo.");
    }
  };

  const toggleHandicap = () => {
    const prev = askHandicap;
    const next = !prev;
    // Desligar o handicap esconderia todas as abas? Mantém o Geral visível.
    if (!next && categories.every((c) => needsHc(c))) {
      const prevCats = categories;
      const cats = ["ABSOLUTO", ...categories];
      setAskHandicap(next);
      setCategories(cats);
      save({ ask_handicap: next, categories: cats }, () => { setAskHandicap(prev); setCategories(prevCats); });
      return;
    }
    setAskHandicap(next);
    save({ ask_handicap: next }, () => setAskHandicap(prev));
  };

  const toggleCategory = (key) => {
    if (!askHandicap && needsHc(key)) return;
    const on = categories.includes(key);
    const next = on ? categories.filter((c) => c !== key) : [...categories, key];
    if (on && next.filter((c) => askHandicap || !needsHc(c)).length === 0) {
      setState("error");
      setMessage("Deixe pelo menos uma categoria no ranking.");
      return;
    }
    const prev = categories;
    setCategories(next);
    save({ categories: next }, () => setCategories(prev));
  };

  const s = {
    card: {
      backgroundColor: theme.card, border: `1px solid ${theme.border}`, borderRadius: 14,
      padding: 18, marginBottom: 20, display: "flex", flexDirection: "column", gap: 18,
    },
    head: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" },
    title: { margin: 0, fontSize: 16, fontWeight: 600, color: theme.textMain, display: "flex", alignItems: "center", gap: 8 },
    label: { fontSize: 14, fontWeight: 600, color: theme.textMain },
    hint: { fontSize: 12, color: theme.textMuted, lineHeight: 1.45, marginTop: 2 },
    groupLabel: { fontSize: 12, color: theme.textMuted, margin: "12px 0 6px" },
    chips: { display: "flex", flexWrap: "wrap", gap: 8 },
  };

  const status = (() => {
    if (state === "saving") return { icon: <LuLoaderCircle size={14} aria-hidden style={{ animation: "tsc-spin 0.9s linear infinite" }} />, text: "Salvando", color: theme.textMuted };
    if (state === "saved") return { icon: <LuCircleCheck size={14} aria-hidden />, text: "Salvo", color: theme.successText };
    if (state === "error") return { icon: <LuCircleAlert size={14} aria-hidden />, text: message, color: theme.dangerText };
    return null;
  })();

  const chip = (key) => {
    const on = categories.includes(key);
    const locked = !askHandicap && needsHc(key);
    const active = on && !locked;
    return (
      <button
        key={key}
        type="button"
        className="tsc-focus"
        onClick={() => toggleCategory(key)}
        disabled={locked}
        aria-pressed={active}
        title={locked ? "Ligue o handicap para usar as categorias Net" : key}
        style={{
          minHeight: 36, padding: "0 12px", borderRadius: 999,
          border: `1px solid ${active ? theme.accent : theme.border}`,
          backgroundColor: active ? theme.accentSoft : "transparent",
          color: active ? theme.textMain : theme.textMuted,
          fontSize: 13, fontWeight: active ? 600 : 500,
          display: "inline-flex", alignItems: "center", gap: 6,
          cursor: locked ? "not-allowed" : "pointer", opacity: locked ? 0.45 : 1,
          transition: "background-color 150ms ease-out, border-color 150ms ease-out, color 150ms ease-out",
        }}
      >
        {active && <LuCheck size={14} aria-hidden color={theme.accentText} />}
        {SHORT[key] || key}
      </button>
    );
  };

  return (
    <section aria-label="Configurações do treino" style={s.card}>
      <style>{`
        @keyframes tsc-spin { to { transform: rotate(360deg) } }
        .tsc-focus:focus-visible { outline: 2px solid ${theme.accent}; outline-offset: 2px; }
        @media (prefers-reduced-motion: reduce) { .tsc-focus { transition: none !important; } }
      `}</style>

      <div style={s.head}>
        <h2 style={s.title}>
          <LuSlidersHorizontal size={18} aria-hidden color={theme.accentText} /> Configurações do treino
        </h2>
        <span aria-live="polite" style={{ fontSize: 12, display: "inline-flex", alignItems: "center", gap: 6, color: status?.color, minHeight: 18 }}>
          {status?.icon}{status?.text}
        </span>
      </div>

      {loading ? (
        <p style={{ margin: 0, fontSize: 13, color: theme.textMuted }}>Carregando configuração...</p>
      ) : options.length === 0 ? null : (
        <>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
            <div style={{ minWidth: 0 }}>
              <div id="tsc-hc-label" style={s.label}>Pedir handicap antes de começar</div>
              <div style={s.hint}>
                {askHandicap
                  ? "O marcador informa o handicap de cada jogador ao iniciar a partida. Usado nas categorias Net."
                  : "A partida começa direto, sem pedir handicap. As categorias Net ficam fora do ranking."}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              className="tsc-focus"
              aria-checked={askHandicap}
              aria-labelledby="tsc-hc-label"
              onClick={toggleHandicap}
              style={{
                flex: "none", width: 48, height: 28, borderRadius: 999, border: "none", padding: 3,
                backgroundColor: askHandicap ? theme.accent : theme.cardLight,
                cursor: "pointer", display: "flex", alignItems: "center",
                justifyContent: askHandicap ? "flex-end" : "flex-start",
                transition: "background-color 150ms ease-out",
              }}
            >
              <span style={{ width: 22, height: 22, borderRadius: "50%", backgroundColor: askHandicap ? theme.accentContrast : theme.textMuted, boxShadow: "0 1px 2px rgba(0,0,0,0.3)" }} />
            </button>
          </div>

          <div style={{ borderTop: `1px solid ${theme.border}`, paddingTop: 16 }}>
            <div style={s.label}>Categorias no ranking do dia</div>
            <div style={s.hint}>
              Toque para mostrar ou esconder. {visible.length === 1 ? "1 aba aparece" : `${visible.length} abas aparecem`} no ranking.
            </div>
            {GROUPS.map((g) => {
              const keys = options.map((o) => o.key).filter(g.test);
              if (keys.length === 0) return null;
              return (
                <div key={g.label}>
                  <div style={s.groupLabel}>{g.label}</div>
                  <div style={s.chips}>{keys.map(chip)}</div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
