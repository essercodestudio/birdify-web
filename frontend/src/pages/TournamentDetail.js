// frontend/src/pages/TournamentDetail.js
// Detalhe do torneio pelo jogador — "modo A" (Onda 2, 2026-11-24).
// Capa → nome e formato → 4 blocos (data, prazo, campo, valor) → inscrição
// (botão grande; depois de inscrito: PIX com copiar + comprovante no WhatsApp)
// → abas com o conteúdo que o admin cadastrou (cada aba só aparece se tiver
// texto) → patrocinadores. Endpoint: GET /inscriptions/tournament/:id.
import React, { useContext, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import api from "../services/api";
import { getUser } from "../services/authStorage";
import { ThemeContext } from "../App";
import { useBirdifyTheme } from "../hooks/useBirdifyTheme";
import { mediaUrl } from "../services/media";
import { LuChevronLeft, LuCopy, LuCheck, LuListOrdered } from "react-icons/lu";

const TZ = "America/Sao_Paulo";
function dataHora(iso) {
  if (!iso) return "--";
  const d = new Date(iso);
  const dia = d.toLocaleDateString("pt-BR", { weekday: "short", day: "numeric", month: "short", timeZone: TZ }).replace(/\./g, "");
  const hora = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
  return `${dia} · ${hora.replace(":00", "h").replace(":", "h").replace(/^0/, "")}`;
}
function dataCurta(iso) {
  if (!iso) return "--";
  return new Date(iso).toLocaleDateString("pt-BR", { day: "numeric", month: "short", timeZone: TZ }).replace(".", "");
}
function slugify(name) {
  return (name || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)+/g, "");
}
function buildWhatsappLink(number, message) {
  if (!number) return "";
  return `https://wa.me/${String(number).replace(/\D/g, "")}?text=${encodeURIComponent(message)}`;
}

export default function TournamentDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const club = useContext(ThemeContext) || {};
  const theme = useBirdifyTheme();
  const [user] = useState(() => getUser());

  const [t, setT] = useState(null); // null = carregando
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  const [aba, setAba] = useState(null);
  const [sponsorIdx, setSponsorIdx] = useState(0);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api.get(`/inscriptions/tournament/${id}`)
      .then((r) => { if (!cancelled) setT(r.data); })
      .catch((e) => {
        if (cancelled) return;
        setErr(e.response?.status === 404 ? "Torneio não encontrado." : "Não foi possível carregar o torneio.");
        setT({});
      });
    return () => { cancelled = true; };
  }, [id]);

  useEffect(() => {
    if (!t?.sponsors || t.sponsors.length <= 1) return undefined;
    const tid = setInterval(() => setSponsorIdx((p) => (p === t.sponsors.length - 1 ? 0 : p + 1)), 4000);
    return () => clearInterval(tid);
  }, [t]);

  const handleInscription = async () => {
    setEnviando(true);
    try {
      await api.post("/inscriptions/create", { tournament_id: t.id, user_id: user.id, category_id: null });
      setT((prev) => ({ ...prev, is_subscribed: 1 }));
    } catch (e) {
      if (e.response?.status === 400) {
        alert("Você já está inscrito! Aguarde a aprovação do organizador.");
        setT((prev) => ({ ...prev, is_subscribed: 1 }));
      } else {
        alert("Erro ao realizar inscrição.");
      }
    } finally {
      setEnviando(false);
    }
  };

  const handleCopyPix = () => {
    if (!t?.payment_info) return;
    navigator.clipboard.writeText(t.payment_info);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const card = { backgroundColor: theme.card, borderRadius: 12, padding: 12, display: "flex", flexDirection: "column", gap: 4 };
  const page = { backgroundColor: theme.bg, minHeight: "100vh", color: theme.textMain, fontFamily: theme.font };
  const wrap = { maxWidth: 560, margin: "0 auto" };

  const hero = (
    <div
      style={{
        position: "relative", height: 200, backgroundColor: theme.border,
        backgroundImage: t?.cover_image_path ? `url(${mediaUrl(t.cover_image_path)})` : "none",
        backgroundSize: "cover", backgroundPosition: "center",
        display: "flex", alignItems: "center", justifyContent: "center",
      }}
    >
      {!t?.cover_image_path && <span style={{ fontSize: 12, color: theme.textMuted }}>{club.name || "Torneio"}</span>}
      <button
        onClick={() => navigate("/torneios")}
        aria-label="Voltar para torneios"
        style={{ position: "absolute", top: 16, left: 16, width: 44, height: 44, borderRadius: 22, border: "none", backgroundColor: "rgba(15, 23, 42, 0.8)", color: "#f1f5f9", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
      >
        <LuChevronLeft size={22} />
      </button>
    </div>
  );

  if (t === null || err || !t?.id) {
    return (
      <div style={page}>
        <div style={wrap}>
          {hero}
          <div style={{ margin: 20, padding: 32, textAlign: "center", borderRadius: 16, border: `1px dashed ${err ? theme.danger : theme.border}`, color: err ? theme.danger : theme.textMuted, fontSize: 14 }}>
            {t === null ? "Carregando torneio…" : err || "Torneio não encontrado."}
          </div>
        </div>
      </div>
    );
  }

  const inscrito = Number(t.is_subscribed) > 0;
  const concluido = t.status === "concluido";
  const aboutText = (t.event_summary && t.event_summary.trim()) || (t.description && t.description.trim()) || "";
  const abas = [
    { id: "sobre", label: "Sobre", content: aboutText },
    { id: "info", label: "Informações", content: t.info_content },
    { id: "programacao", label: "Programação", content: t.schedule_content },
    { id: "premiacao", label: "Premiação", content: t.prizes_content },
    { id: "regras", label: "Regras", content: t.rules_content },
  ].filter((a) => a.content && String(a.content).trim());
  const abaAtual = abas.find((a) => a.id === aba) || abas[0];

  const whatsappLink = inscrito
    ? buildWhatsappLink(t.whatsapp_contact, `Olá! Sou o jogador *${user?.name || ""}*. \n\nSegue o meu comprovante de pagamento referente ao torneio *${t.name}*:`)
    : "";

  const chips = [
    t.format === "tee_time" ? "Tee time" : "Shotgun",
    t.modality === "doubles" ? "Duplas" : "Individual",
    t.scoring_type === "result_points" ? "Pontos por resultado" : "Stroke play",
    Number(t.total_rounds) > 1 ? `${t.total_rounds} rodadas` : null,
  ].filter(Boolean);
  const local = t.course_name ? `${t.course_name}${t.course_city ? ` · ${t.course_city}/${t.course_state}` : ""}` : "A definir";

  return (
    <div style={page}>
      <div style={wrap}>
        {hero}
        <div style={{ position: "relative", marginTop: -24, backgroundColor: theme.bg, borderRadius: "24px 24px 0 0", padding: "20px 20px 32px", display: "flex", flexDirection: "column", gap: 18 }}>

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <span style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {chips.map((c) => (
                <span key={c} style={{ fontSize: 11, fontWeight: 600, backgroundColor: theme.card, color: "#e2e8f0", borderRadius: 999, padding: "4px 10px" }}>{c}</span>
              ))}
            </span>
            <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700, letterSpacing: -0.4 }}>{t.name}</h1>
            {club.name && <span style={{ fontSize: 14, color: theme.textMuted }}>{club.name}</span>}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
            <div style={card}><span style={{ fontSize: 12, color: theme.textMuted }}>Data</span><span style={{ fontSize: 14, fontWeight: 600 }}>{dataHora(t.start_date)}</span></div>
            <div style={card}><span style={{ fontSize: 12, color: theme.textMuted }}>Inscrições até</span><span style={{ fontSize: 14, fontWeight: 600 }}>{t.registration_deadline ? dataCurta(t.registration_deadline) : "Sem prazo"}</span></div>
            <div style={card}><span style={{ fontSize: 12, color: theme.textMuted }}>Campo</span><span style={{ fontSize: 14, fontWeight: 600 }}>{local}</span></div>
            <div style={card}><span style={{ fontSize: 12, color: theme.textMuted }}>Valor</span><span style={{ fontSize: 14, fontWeight: 600 }}>{t.fee || "Grátis"}</span></div>
          </div>

          {/* Inscrição */}
          {concluido ? (
            <button
              onClick={() => navigate(`/leaderboard/${t.id}-${slugify(t.name)}`)}
              style={{ height: 52, borderRadius: 14, border: "none", backgroundColor: theme.accent, color: theme.accentContrast, fontFamily: "inherit", fontSize: 15, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}
            >
              <LuListOrdered size={18} aria-hidden /> Ver classificação final
            </button>
          ) : !inscrito ? (
            <button
              onClick={handleInscription}
              disabled={enviando}
              style={{ height: 52, borderRadius: 14, border: "none", backgroundColor: theme.accent, color: theme.accentContrast, fontFamily: "inherit", fontSize: 16, fontWeight: 700, cursor: enviando ? "wait" : "pointer", opacity: enviando ? 0.7 : 1 }}
            >
              {enviando ? "Enviando…" : "Inscrever-se"}
            </button>
          ) : (
            <section aria-label="Sua inscrição" style={{ backgroundColor: theme.card, border: `1px solid ${theme.accent}`, borderRadius: 16, padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
              <span style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 15, fontWeight: 600 }}>
                <LuCheck size={20} color={theme.accent} aria-hidden /> Você está inscrito
              </span>
              <span style={{ fontSize: 13, color: theme.textMuted, lineHeight: 1.5 }}>
                {t.payment_info
                  ? "Pague pelo PIX abaixo e mande o comprovante. O clube aprova a sua vaga."
                  : "Aguarde a aprovação do clube. O aviso aparece aqui no app."}
              </span>
              {t.payment_info && (
                <>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    <span style={{ fontSize: 12, color: theme.textMuted }}>Chave PIX do clube · {(t.pix_key_type || "Chave aleatória").toLowerCase()}</span>
                    <span style={{ backgroundColor: theme.bg, borderRadius: 10, padding: 12, fontSize: 14, fontFamily: "ui-monospace, monospace", wordBreak: "break-all" }}>{t.payment_info}</span>
                  </div>
                  <button
                    onClick={handleCopyPix}
                    style={{ height: 48, borderRadius: 12, fontFamily: "inherit", fontSize: 15, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, ...(copied ? { border: `1px solid ${theme.accent}`, backgroundColor: "transparent", color: theme.accent } : { border: "none", backgroundColor: theme.accent, color: theme.accentContrast }) }}
                  >
                    {copied ? <LuCheck size={18} aria-hidden /> : <LuCopy size={18} aria-hidden />}
                    {copied ? "Chave copiada" : "Copiar chave PIX"}
                  </button>
                </>
              )}
              {whatsappLink && (
                <a href={whatsappLink} target="_blank" rel="noreferrer" style={{ height: 48, borderRadius: 12, border: "1px solid #475569", color: theme.textMain, textDecoration: "none", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 15, fontWeight: 600 }}>
                  Enviar comprovante no WhatsApp
                </a>
              )}
            </section>
          )}

          {/* Conteúdo do torneio em abas */}
          {abas.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div role="tablist" aria-label="Informações do torneio" style={{ display: "flex", gap: 20, borderBottom: `1px solid ${theme.border}`, overflowX: "auto" }}>
                {abas.map((a) => {
                  const sel = abaAtual.id === a.id;
                  return (
                    <button
                      key={a.id}
                      role="tab"
                      aria-selected={sel}
                      onClick={() => setAba(a.id)}
                      style={{ height: 44, padding: 0, border: "none", background: "transparent", fontFamily: "inherit", fontSize: 14, cursor: "pointer", marginBottom: -1, whiteSpace: "nowrap", color: sel ? "#f8fafc" : theme.textMuted, fontWeight: sel ? 600 : 500, borderBottom: `2px solid ${sel ? theme.accent : "transparent"}` }}
                    >
                      {a.label}
                    </button>
                  );
                })}
              </div>
              <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: "#cbd5e1", whiteSpace: "pre-wrap" }}>{abaAtual.content}</p>
            </div>
          )}

          {/* Patrocinadores */}
          {t.sponsors?.length > 0 && (
            <div style={{ borderTop: `1px solid ${theme.border}`, paddingTop: 16, textAlign: "center", display: "flex", flexDirection: "column", gap: 12, alignItems: "center" }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: theme.textMuted, textTransform: "uppercase", letterSpacing: 0.8 }}>Patrocínio</span>
              <img
                key={sponsorIdx}
                src={mediaUrl(t.sponsors[sponsorIdx].image_url)}
                alt={t.sponsors[sponsorIdx].name || "Patrocinador"}
                style={{ maxHeight: 80, maxWidth: 240, objectFit: "contain" }}
              />
              {t.sponsors.length > 1 && (
                <div style={{ display: "flex", gap: 4 }}>
                  {t.sponsors.map((s, idx) => (
                    <button
                      key={idx}
                      onClick={() => setSponsorIdx(idx)}
                      aria-label={`Ver patrocinador ${idx + 1}`}
                      style={{ width: 24, height: 24, border: "none", background: "transparent", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", padding: 0 }}
                    >
                      <span style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: sponsorIdx === idx ? theme.accent : theme.border }} />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
