// frontend/src/pages/Dashboard.js
import React, { useState, useEffect, useCallback } from 'react';
import { useBirdifyTheme } from "../hooks/useBirdifyTheme";
import api from '../services/api';
import { getUser } from '../services/authStorage';
import { useNavigate } from 'react-router-dom';
import AdminNavMenu from '../components/AdminNavMenu';
import { downloadFile } from '../services/download';
import { mediaUrl } from '../services/media';
import { LuCalendarDays, LuMapPin, LuLink, LuTrash2, LuUpload, LuX, LuPlus } from 'react-icons/lu';
import { TOURNAMENT_CATEGORIES, buildCategoryName } from '../utils/categories';

// ─── Pontuação por Resultado (Onda A · commit 5 · 2026-08-31) ────────────────
// Ordem canônica dos resultados (melhor → pior). Bate com backend RESULT_KINDS.
const RESULT_KINDS = ['hio', 'albatross', 'eagle', 'birdie', 'par', 'bogey', 'double_bogey', 'triple_bogey'];
// Rótulos exibidos pro admin no painel de config. Emojis intencionalmente
// evitados (design system Birdify).
const RESULT_LABELS = {
  hio: 'Hole in One',
  albatross: 'Albatross',
  eagle: 'Eagle',
  birdie: 'Birdie',
  par: 'Par',
  bogey: 'Bogey',
  double_bogey: 'Double Bogey',
  triple_bogey: 'Triple Bogey',
};
// Defaults sugeridos (padrão Stableford básico) — batem 1:1 com backend
// DEFAULT_RESULT_POINTS pra evitar surpresa se admin salvar sem tocar nos valores.
const DEFAULT_RESULT_POINTS = {
  hio: 8, albatross: 6, eagle: 5, birdie: 3, par: 2, bogey: 1, double_bogey: 0, triple_bogey: -1,
};

// ─── helpers de fuso horário (Brasília) ──────────────────────────────────────
const TZ = 'America/Sao_Paulo';

// Formata qualquer data/datetime no formato brasileiro: DD/MM/YYYY HH:mm
const fmtBR = (dateStr) => {
  if (!dateStr) return '—';
  try {
    return new Date(dateStr).toLocaleString('pt-BR', {
      timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });
  } catch { return '—'; }
};

// Prepara valor para <input type="datetime-local"> em horário de Brasília
const formatForInput = (d) => {
  if (!d) return '';
  // toLocaleString('sv-SE') dá formato "YYYY-MM-DD HH:MM:SS" sem sufixo de fuso
  return new Date(d).toLocaleString('sv-SE', { timeZone: TZ }).replace(' ', 'T').slice(0, 16);
};

// True se a data do torneio for hoje em horário de Brasília
const isToday = (dateStr) => {
  if (!dateStr) return false;
  const d = new Date(dateStr).toLocaleDateString('pt-BR', { timeZone: TZ });
  const n = new Date().toLocaleDateString('pt-BR', { timeZone: TZ });
  return d === n;
};

// "Agora" no formato do <input type="datetime-local">, em horário de Brasília.
// Usa TZ pra bater com o que o input mostra pro admin.
const nowLocalInput = () =>
  new Date().toLocaleString('sv-SE', { timeZone: TZ }).replace(' ', 'T').slice(0, 16);

// Sanidade: impede ano absurdo tipo 9999 (o max do input já cobre no clique, mas
// mensagem melhor se o admin colar/digitar).
const validYear = (dateStr) => {
  if (!dateStr) return true;
  const y = new Date(dateStr).getFullYear();
  return y >= 2020 && y <= 2035;
};

// Item 1+2 (2026-08-28 tarde): a aba "Treinos do Dia" que existia aqui foi
// EXTRAÍDA pra tela própria em /admin/treinos (AdminTrainings), agrupada por
// dia. O Dashboard voltou a ser só de torneios, alinhado ao pedido "Meus
// Torneios mostra SÓ torneios de verdade".
function Dashboard() {
  const navigate = useNavigate();

  const [tournaments, setTournaments] = useState([]);
  const [courses, setCourses] = useState([]);

  const [newTournamentName, setNewTournamentName] = useState('');
  const [newTournamentDate, setNewTournamentDate] = useState('');
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [format, setFormat] = useState('shotgun');
  const [description, setDescription] = useState('');
  const [paymentInfo, setPaymentInfo] = useState('');
  const [fee, setFee] = useState('');

  // Máscara de moeda: usuário digita só números e o campo formata como R$ automaticamente.
  // Estilo "centavos" (padrão bancário BR): 15000 → R$ 150,00. Campo vazio permanece vazio.
  const formatFeeBRL = (raw) => {
    const digits = String(raw).replace(/\D/g, '');
    if (!digits) return '';
    return (parseInt(digits, 10) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  };
  const [pixKeyType, setPixKeyType] = useState('Chave Aleatória'); 
  const [whatsappContact, setWhatsappContact] = useState('');
  const [registrationDeadline, setRegistrationDeadline] = useState('');
  
  const [sponsors, setSponsors] = useState([]);
  const [sponsorName, setSponsorName] = useState('');
  const [sponsorLogo, setSponsorLogo] = useState('');
  const [sponsorUploading, setSponsorUploading] = useState(false);

  // Onda C · Fase C.5 · commit 3/3: conteudo rico do torneio.
  // cover_image_path e' upload dedicado (POST /:id/cover) — so disponivel
  // em modo edicao, porque precisa do id. Em modo criacao, admin salva
  // primeiro, edita depois pra adicionar capa.
  const [coverImagePath, setCoverImagePath] = useState('');
  const [coverUploading, setCoverUploading] = useState(false);
  const [eventSummary, setEventSummary] = useState('');
  const [infoContent, setInfoContent] = useState('');
  const [scheduleContent, setScheduleContent] = useState('');
  const [prizesContent, setPrizesContent] = useState('');
  const [rulesContent, setRulesContent] = useState('');

  // Fonte única das categorias — utils/categories.js (compartilhada com os leaderboards)
  const defaultCategories = TOURNAMENT_CATEGORIES;
  const [selectedCategories, setSelectedCategories] = useState([]);

  const [isEditing, setIsEditing] = useState(false);
  // Modo A (Onda 5, 2026-11-24): a tela abre na lista; criar/editar vira
  // formulário em 5 passos. Toda a lógica e os campos são os mesmos de antes.
  const [view, setView] = useState('lista');      // 'lista' | 'form'
  const [step, setStep] = useState(1);            // 1..5
  const [listTab, setListTab] = useState('abertos');
  const [editTournamentId, setEditTournamentId] = useState(null);

  // Item 5 · commit 3 (2026-08-28): torneio multi-rodada.
  // Toggle default OFF → UX antiga preservada (backend cria round 1 sozinho).
  // Toggle ON → admin preenche N rodadas (round_date + course_id por rodada).
  // Regras validadas server-side: length==total_rounds, sequencial 1..N,
  // round_date estritamente crescente, cursos do clube.
  const [multiRound, setMultiRound] = useState(false);
  const [rounds, setRounds] = useState([]); // [{round_number, round_date, course_id}]

  // Onda A · commit 5 (2026-08-31): tipo de marcação do torneio.
  // 'strokes' (default) = comportamento atual, ranking por tacadas brutas.
  // 'result_points' = ranking por soma de pontos configurados em resultPoints.
  const [scoringType, setScoringType] = useState('strokes');
  // Onda B · Commit 3.8: modality — ortogonal ao scoring_type. Individual (default)
  // preserva 100% do fluxo antigo. Doubles ativa cadastro de duplas + score por dupla.
  const [modality, setModality] = useState('individual');
  // Fase 2 · Commit 2.3 (2026-09-09): toggle "pedir handicap ao entrar no grupo".
  // Default true = comportamento historico (modal HANDICAPS abre em JoinGame.js).
  // false = pula modal, entra direto no scorecard, Leaderboard/Scorecard escondem
  // Net (implementacao nos commits 2.4 + 2.5).
  const [askHandicap, setAskHandicap] = useState(true);
  const [resultPoints, setResultPoints] = useState({ ...DEFAULT_RESULT_POINTS });
  // Bloco 2 · Commit 2.3 (2026-09-01): admin pode ligar/desligar cada kind.
  // Default = todos habilitados. Kind desabilitado NÃO aparece no ResultPicker
  // do jogador nem no dropdown do AdminScoreEditor; scores antigos daquele kind
  // continuam contando no leaderboard.
  const DEFAULT_ENABLED = RESULT_KINDS.reduce((m, k) => ({ ...m, [k]: true }), {});
  const [resultKindEnabled, setResultKindEnabled] = useState(DEFAULT_ENABLED);

  const birdTheme = useBirdifyTheme();

  const theme = { ...birdTheme, gold: birdTheme.goldText,
    bg: birdTheme.bg,
    card: birdTheme.card,
    cardLight: birdTheme.cardLight,
    accent: birdTheme.mode === "light" ? "#15803d" : "#22c55e",
    
    textMain: birdTheme.textMain,
    textMuted: birdTheme.textMuted,
    
    
  };

  const fetchTournaments = useCallback(async () => {
    try {
      const response = await api.get('/tournaments/list');
      setTournaments(response.data);
    } catch (error) { console.error("Erro ao buscar torneios:", error); }
  }, []);

  const fetchCourses = useCallback(async () => {
    try {
      const response = await api.get('/courses/list');
      setCourses(response.data);
    } catch (error) { console.error("Erro ao buscar campos:", error); }
  }, []);

  useEffect(() => {
    const parsedUser = getUser();
    if (!parsedUser) { navigate('/login'); return; }
    if (parsedUser.role !== 'ADMIN') { navigate('/'); return; }
    fetchTournaments();
    fetchCourses();
  }, [navigate, fetchTournaments, fetchCourses]);

  const handleCopyLink = (id) => {
    const link = `${window.location.origin}/leaderboard/${id}?public=true`;
    navigator.clipboard.writeText(link).then(() => {
      alert("Link Público copiado!");
    });
  };
  const toggleCategory = (cat) => {
    setSelectedCategories(prev => prev.includes(cat) ? prev.filter(c => c !== cat) : [...prev, cat]);
  };

  // Criar categoria só deste torneio (2026-12-15): gênero, Net/Gross, sigla e
  // faixa de handicap. Vira um nome no mesmo formato das padrão
  // ("Masculino Net (M1) - 0 a 16") e o ranking lê a faixa do nome.
  const [catForm, setCatForm] = useState(null); // null = fechado
  const [catError, setCatError] = useState('');
  const openCatForm = () => { setCatError(''); setCatForm({ gender: 'M', net: true, code: '', min: '', max: '' }); };
  const catDraftName = () => {
    if (!catForm) return '';
    const code = catForm.code.trim() || (catForm.gender === 'F' ? 'F1' : catForm.gender === 'M' ? 'M1' : 'L1');
    return buildCategoryName({ ...catForm, code, min: catForm.min.replace(',', '.'), max: catForm.max.replace(',', '.') });
  };
  const addCustomCategory = () => {
    const code = catForm.code.trim();
    const min = catForm.min.trim().replace(',', '.');
    const max = catForm.max.trim().replace(',', '.');
    if (!code) return setCatError('Dê uma sigla para a categoria (ex.: M1).');
    if (/[()]/.test(code) || code.length > 12) return setCatError('A sigla pode ter até 12 caracteres, sem parênteses.');
    if ((min === '') !== (max === '')) return setCatError('Preencha o handicap inicial e o final, ou deixe os dois em branco.');
    if (min !== '') {
      const a = Number(min), b = Number(max);
      if (!/^\d+(\.\d+)?$/.test(min) || !/^\d+(\.\d+)?$/.test(max)) return setCatError('Use só números no handicap (ex.: 16 ou 16.5).');
      if (a > b) return setCatError('O handicap inicial precisa ser menor que o final.');
      if (b > 54) return setCatError('O handicap final vai até 54.');
    }
    const name = buildCategoryName({ ...catForm, code, min, max });
    if (selectedCategories.includes(name)) return setCatError('Essa categoria já está no torneio.');
    setSelectedCategories(prev => [...prev, name]);
    setCatForm(null);
    setCatError('');
  };

  const handleAddSponsor = (e) => {
    e.preventDefault();
    if(sponsorName) {
        setSponsors([...sponsors, { name: sponsorName, image_url: sponsorLogo }]);
        setSponsorName(''); setSponsorLogo('');
    }
  };

  // Onda C · Fase C.5 · commit 3/3: upload da capa do torneio.
  // Rota dedicada POST /tournaments/:id/cover (multer + tenant path).
  // Handler so e' chamado em modo edicao (editTournamentId presente) —
  // em modo criacao o input nem aparece (msg orienta salvar antes).
  // Cache-bust com ?t=Date.now() porque o filename e' deterministico.
  const handleCoverUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !editTournamentId) return;
    if (file.size > 3 * 1024 * 1024) { alert('Capa deve ter ate 3MB.'); return; }
    setCoverUploading(true);
    try {
      const fd = new FormData();
      fd.append('cover', file);
      const res = await api.post(`/tournaments/${editTournamentId}/cover`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setCoverImagePath(`${res.data.cover_image_path}?t=${Date.now()}`);
    } catch (err) {
      alert(err.response?.data?.error || 'Falha no upload da capa.');
    } finally {
      setCoverUploading(false);
    }
  };

  // Upload da logo do patrocinador — reaproveita /api/sponsors/upload.
  // Não adiciona à lista sozinho: preenche sponsorLogo e o admin clica em
  // "ADICIONAR" quando o nome + logo estiverem prontos.
  const handleSponsorLogoUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSponsorUploading(true);
    try {
      const fd = new FormData();
      fd.append('logo', file);
      const res = await api.post('/sponsors/upload', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setSponsorLogo(res.data.url);
    } catch (err) {
      alert(err.response?.data?.error || 'Falha no upload da logo.');
    } finally {
      setSponsorUploading(false);
    }
  };

  const handleExport = async (id) => {
    try {
      await downloadFile(`/export/${id}`, `torneio_${id}.xlsx`);
    } catch {
      alert('Erro ao exportar. Confira se você está logado como administrador do clube.');
    }
  };

  const handleDeleteTournament = async (id, name) => {
    if (window.confirm(`ATENÇÃO: Deseja excluir "${name}"?`) && window.confirm(`TEM CERTEZA ABSOLUTA?`)) {
        try { await api.delete(`/tournaments/delete/${id}`); fetchTournaments(); }
        catch (e) { alert('Erro ao excluir.'); }
    }
  };

  const handleToggleStatus = async (id, status) => {
    const newStatus = status === 'OPEN' ? 'concluido' : 'OPEN';
    if (window.confirm(`Deseja alterar o status?`)) {
        try { await api.put(`/tournaments/status/${id}`, { status: newStatus }); fetchTournaments(); }
        catch (e) { alert('Erro no status.'); }
    }
  };

  const handleSubmitTournament = async (e) => {
    e.preventDefault();
    // Bloco 1 · Commit 1.1 (2026-09-01): torneio result_points ignora categorias
    // do form — Leaderboard mostra Masculino/Feminino fixo. Skip da validação
    // "escolha pelo menos 1 categoria" nesse modo; strokes segue exigindo.
    if (!selectedCourseId) { alert("Selecione o campo do torneio."); return; }
    if (scoringType !== 'result_points' && modality !== 'doubles' && selectedCategories.length === 0) {
      alert("Preencha os campos obrigatórios e escolha pelo menos 1 categoria."); return;
    }
    if (!validYear(newTournamentDate)) { alert('Ano da data do torneio inválido.'); return; }
    if (registrationDeadline && !validYear(registrationDeadline)) { alert('Ano da data limite inválido.'); return; }

    // Não permite data no passado (só na criação — em edição de torneio antigo,
    // a data pode legitimamente já ter passado; nesse caso só valida consistência)
    const now = nowLocalInput();
    if (!isEditing) {
      if (newTournamentDate && newTournamentDate < now) {
        alert('A data do torneio deve ser futura.'); return;
      }
      if (registrationDeadline && registrationDeadline < now) {
        alert('A data limite de inscrição deve ser futura.'); return;
      }
    }
    if (registrationDeadline && newTournamentDate && registrationDeadline >= newTournamentDate) {
      alert('A data limite de inscrição deve ser anterior à data do torneio.'); return;
    }

    // Item 5 · commit 3: valida rounds client-side antes de submeter — bate com as
    // regras do backend (validateRoundsPayload) pra dar feedback imediato. Ordem
    // estritamente crescente, sequência 1..N, curso preenchido em cada linha.
    let roundsPayload = undefined;
    let totalRoundsPayload = 1;
    if (multiRound) {
      if (rounds.length < 2 || rounds.length > 10) {
        alert('Torneio multi-rodada precisa entre 2 e 10 rodadas.'); return;
      }
      for (let i = 0; i < rounds.length; i++) {
        const r = rounds[i];
        if (Number(r.round_number) !== i + 1) {
          alert(`Numeração das rodadas precisa ser 1..${rounds.length} sem gaps.`); return;
        }
        if (!r.round_date || !validYear(r.round_date)) {
          alert(`R${r.round_number}: data inválida.`); return;
        }
        if (!r.course_id) {
          alert(`R${r.round_number}: escolha o campo.`); return;
        }
        if (i > 0 && r.round_date <= rounds[i - 1].round_date) {
          alert(`R${r.round_number} precisa ser depois de R${r.round_number - 1}.`); return;
        }
        if (!isEditing && r.round_date < now) {
          alert(`R${r.round_number}: data no passado.`); return;
        }
      }
      roundsPayload = rounds.map(r => ({
        round_number: Number(r.round_number),
        round_date: r.round_date,
        course_id: Number(r.course_id),
      }));
      totalRoundsPayload = rounds.length;
    }

    // Onda A · commit 5: valida result_points client-side quando result_points ativo.
    // Precisa ter todos os 8 kinds preenchidos com inteiro. Bate com validação
    // server-side em buildResultPointsMap (tournamentController).
    // Bloco 2 · Commit 2.3: também envia enabled por kind e valida que pelo
    // menos 1 fique ativo (Scorecard vazio nao ajuda ninguem).
    let resultPointsPayload;
    if (scoringType === 'result_points') {
      const missing = RESULT_KINDS.filter(k => {
        const v = resultPoints[k];
        return v === undefined || v === null || v === '' || !Number.isFinite(Number(v));
      });
      if (missing.length > 0) {
        alert(`Preencha os pontos de: ${missing.map(k => RESULT_LABELS[k]).join(', ')}`);
        return;
      }
      const anyEnabled = RESULT_KINDS.some(k => resultKindEnabled[k]);
      if (!anyEnabled) {
        alert('Ative pelo menos um tipo de resultado — senão o Scorecard fica sem opção.');
        return;
      }
      resultPointsPayload = RESULT_KINDS.map(k => ({
        result_kind: k,
        points: Number(resultPoints[k]),
        enabled: resultKindEnabled[k] ? 1 : 0,
      }));
    }

    // Bloco 1 · Commit 1.1: em result_points, envia categories=[] pra manter
    // tournament_categories vazio (Leaderboard usa Masculino/Feminino hardcoded).
    // Onda B · Commit 3.8: em doubles, tambem envia categories=[] — categorias
    // fixas Livre/Masc/Fem/Mista sao derivadas dos generos dos jogadores no
    // leaderboard (decisao 3), nao vem de tournament_categories.
    const skipCategories = scoringType === 'result_points' || modality === 'doubles';
    const categoriesPayload = skipCategories ? [] : selectedCategories;
    const payload = {
      name: newTournamentName, start_date: newTournamentDate, course_id: selectedCourseId,
      description, fee, payment_info: paymentInfo, pix_key_type: pixKeyType, whatsapp_contact: whatsappContact,
      registration_deadline: registrationDeadline, categories: categoriesPayload, sponsors,
      format,
      total_rounds: totalRoundsPayload,
      scoring_type: scoringType,
      modality,
      ask_handicap: askHandicap ? 1 : 0,
      // Onda C · Fase C.5 · commit 3/3: conteudo rico (cover_image_path
      // NAO vai no body — vem por rota separada POST /:id/cover).
      event_summary: eventSummary,
      info_content: infoContent,
      schedule_content: scheduleContent,
      prizes_content: prizesContent,
      rules_content: rulesContent,
      ...(roundsPayload ? { rounds: roundsPayload } : {}),
      ...(resultPointsPayload ? { result_points: resultPointsPayload } : {}),
    };
    
    try {
      if (isEditing) await api.put(`/tournaments/update/${editTournamentId}`, payload);
      else await api.post('/tournaments/create', payload);
      handleCancelEdit(); fetchTournaments();
      alert('Sucesso!');
    } catch (error) { alert('Erro ao salvar.'); }
  };

  const handleEditClick = async (id) => {
    try {
      const res = await api.get(`/tournaments/${id}`);
      const t = res.data;
      setNewTournamentName(t.name);
      setNewTournamentDate(formatForInput(t.start_date));
      setSelectedCourseId(t.course_id);
      setDescription(t.description || '');
      setFee(t.fee || '');
      setPaymentInfo(t.payment_info || '');
      setWhatsappContact(t.whatsapp_contact || '');
      setRegistrationDeadline(formatForInput(t.registration_deadline));
      setSelectedCategories(t.categories || []);
      setSponsors(t.sponsors || []);
      setPixKeyType(t.pix_key_type || 'Chave Aleatória');
      setFormat(t.format === 'tee_time' ? 'tee_time' : 'shotgun');
      // Onda C · Fase C.5 · commit 3/3: hidrata conteudo rico. Cover
      // ganha cache-bust pra forcar reload se foi trocada em outra sessao.
      setCoverImagePath(t.cover_image_path ? `${t.cover_image_path}?t=${Date.now()}` : '');
      setEventSummary(t.event_summary || '');
      setInfoContent(t.info_content || '');
      setScheduleContent(t.schedule_content || '');
      setPrizesContent(t.prizes_content || '');
      setRulesContent(t.rules_content || '');
      // Item 5 · commit 3: hidrata estado multi-rodada quando o torneio tem >1 round
      const tr = Number(t.total_rounds || 1);
      if (tr > 1 && Array.isArray(t.rounds)) {
        setMultiRound(true);
        setRounds(t.rounds.map(r => ({
          round_number: Number(r.round_number),
          round_date: formatForInput(r.round_date),
          course_id: r.course_id,
        })));
      } else {
        setMultiRound(false);
        setRounds([]);
      }
      // Onda A · commit 5: hidrata scoring_type + result_points. Se torneio é strokes
      // (o caso comum) mantém defaults no state — se admin marcar result_points depois,
      // já tem valores válidos pra editar sem começar do zero.
      const st = t.scoring_type === 'result_points' ? 'result_points' : 'strokes';
      setScoringType(st);
      // Onda B · Commit 3.8: hidrata modality. Default 'individual' preserva comportamento antigo.
      setModality(t.modality === 'doubles' ? 'doubles' : 'individual');
      // Fase 2 · Commit 2.3: hidrata ask_handicap. Torneios pre-existentes ao
      // deploy vem sem o campo no response — Number(undefined ?? 1)===1 preserva
      // o padrao "pede handicap". Backend garante DEFAULT 1 pra novos.
      setAskHandicap(Number(t.ask_handicap ?? 1) === 1);
      if (st === 'result_points' && Array.isArray(t.result_points) && t.result_points.length > 0) {
        const map = { ...DEFAULT_RESULT_POINTS };
        // Bloco 2 · Commit 2.3: hidrata enabled (default true se backend ainda
        // nao devolveu — retrocompat com response Onda A pura antes do 2.2).
        const enabledMap = { ...DEFAULT_ENABLED };
        t.result_points.forEach(({ result_kind, points, enabled }) => {
          map[result_kind] = Number(points);
          enabledMap[result_kind] = enabled === undefined ? true : Number(enabled) === 1;
        });
        setResultPoints(map);
        setResultKindEnabled(enabledMap);
      } else {
        setResultPoints({ ...DEFAULT_RESULT_POINTS });
        setResultKindEnabled({ ...DEFAULT_ENABLED });
      }
      setIsEditing(true);
      setEditTournamentId(t.id);
      setView('form'); setStep(1);
      window.scrollTo(0, 0);
    } catch (error) { alert('Erro ao carregar dados.'); }
  };

  const handleCancelEdit = () => {
    setNewTournamentName(''); setNewTournamentDate(''); setSelectedCourseId('');
    setDescription(''); setFee(''); setPaymentInfo(''); setWhatsappContact(''); setRegistrationDeadline('');
    setSelectedCategories([]); setSponsors([]); setPixKeyType('Chave Aleatória');
    setFormat('shotgun');
    setMultiRound(false); setRounds([]);
    setScoringType('strokes'); setResultPoints({ ...DEFAULT_RESULT_POINTS });
    setResultKindEnabled({ ...DEFAULT_ENABLED });
    setModality('individual');
    setAskHandicap(true);
    // Onda C · Fase C.5 · commit 3/3: reseta conteudo rico.
    setCoverImagePath(''); setEventSummary(''); setInfoContent('');
    setScheduleContent(''); setPrizesContent(''); setRulesContent('');
    setIsEditing(false); setEditTournamentId(null);
    setView('lista'); setStep(1);
  };

  // Item 5 · commit 3 — helpers de multi-rodada
  //
  // toggleMultiRound: ao LIGAR, se ainda não há rounds, pré-preenche R1 com o
  // (start_date, course_id) atuais + R2 vazia (dá pro admin visualizar o padrão).
  // Ao DESLIGAR, apaga o array — envio ao backend fica sem rounds[].
  const toggleMultiRound = (on) => {
    setMultiRound(on);
    if (on && rounds.length === 0) {
      setRounds([
        { round_number: 1, round_date: newTournamentDate || '', course_id: selectedCourseId || '' },
        { round_number: 2, round_date: '', course_id: selectedCourseId || '' },
      ]);
    }
  };

  const updateRound = (idx, patch) => {
    setRounds(prev => prev.map((r, i) => i === idx ? { ...r, ...patch } : r));
  };

  const addRound = () => {
    if (rounds.length >= 10) return;
    setRounds(prev => [
      ...prev,
      { round_number: prev.length + 1, round_date: '', course_id: prev[prev.length - 1]?.course_id || selectedCourseId || '' },
    ]);
  };

  const removeRound = (idx) => {
    if (rounds.length <= 2) return; // multi-rodada exige >= 2
    setRounds(prev => prev
      .filter((_, i) => i !== idx)
      .map((r, i) => ({ ...r, round_number: i + 1 }))
    );
  };

  const styles = {
    container: { padding: '28px 32px 40px', backgroundColor: theme.bg, minHeight: '100vh', color: theme.textMain, boxSizing: 'border-box' },
    card: { backgroundColor: theme.card, padding: '24px', borderRadius: '16px', display: 'flex', flexDirection: 'column', gap: '18px' },
    sectionTitle: { fontSize: '15px', color: theme.textMain, fontWeight: 600, marginBottom: '12px' },
    formGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' },
    inputGroup: { display: 'flex', flexDirection: 'column', gap: '6px' },
    label: { fontSize: '12px', color: theme.textSub, fontWeight: 600, letterSpacing: '0.3px' },
    input: { padding: '0 12px', minHeight: '44px', borderRadius: '10px', border: `1px solid ${theme.cardLight}`, backgroundColor: theme.bg, color: theme.textMain, fontSize: '14px', boxSizing: 'border-box' },
    textarea: { padding: '10px 12px', borderRadius: '10px', border: `1px solid ${theme.cardLight}`, backgroundColor: theme.bg, color: theme.textMain, minHeight: '80px', fontSize: '14px', fontFamily: 'inherit' },
    btnPrimary: { backgroundColor: theme.accent, color: '#052e16', border: 'none', height: '44px', padding: '0 22px', borderRadius: '10px', fontWeight: 700, fontSize: '14px', cursor: 'pointer' },
    btnGhost: { backgroundColor: 'transparent', color: theme.textMain, border: `1px solid ${theme.border}`, height: '36px', padding: '0 12px', borderRadius: '8px', fontWeight: 600, fontSize: '13px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' },
    btnAction: { padding: '8px 12px', borderRadius: '8px', border: 'none', cursor: 'pointer', fontSize: '12px', fontWeight: 'bold', color: '#fff' },
  };


  const STEP_LABELS = ['Básico', 'Formato', 'Inscrição', 'Página', 'Revisar'];
  const courseName = (courses.find(c => String(c.id) === String(selectedCourseId)) || {}).name || '—';
  const fmtInput = (v) => (v ? v.replace('T', ' às ').split('-').reverse().join('/').replace(/^(\d{2})\/(\d{2} às [\d:]+)\/(\d{4})$/, '$1/$3/$2') : '—');

  // Confere o mínimo de cada passo antes de avançar.
  const stepError = (n) => {
    if (n === 1) {
      if (!newTournamentName.trim()) return 'Informe o nome do torneio.';
      if (!selectedCourseId) return 'Selecione o campo.';
      if (!newTournamentDate) return 'Informe a data e a hora.';
      if (multiRound && rounds.some(r => !r.round_date || !r.course_id)) return 'Preencha data e campo de todas as rodadas.';
    }
    if (n === 2 && scoringType !== 'result_points' && modality !== 'doubles' && selectedCategories.length === 0) {
      return 'Escolha pelo menos 1 categoria.';
    }
    return null;
  };
  const goStep = (n) => {
    for (let i = 1; i < n; i++) {
      const err = stepError(i);
      if (err) { alert(err); setStep(i); return; }
    }
    setStep(n);
    window.scrollTo(0, 0);
  };
  const onFormSubmit = (e) => {
    if (step < 5) { e.preventDefault(); goStep(step + 1); return; }
    const err = stepError(1) || stepError(2);
    if (err) { e.preventDefault(); alert(err); setStep(stepError(1) ? 1 : 2); return; }
    handleSubmitTournament(e);
  };

  const abertos = tournaments.filter(t => t.status !== 'concluido');
  const concluidos = tournaments.filter(t => t.status === 'concluido');
  const listaAtual = listTab === 'abertos' ? abertos : concluidos;

  const resumo = [
    ['Nome', newTournamentName || '—'],
    ['Campo', courseName],
    ['Data', fmtInput(newTournamentDate)],
    ['Rodadas', multiRound ? `${rounds.length} rodadas` : '1 rodada'],
    ['Saída', format === 'tee_time' ? 'Tee time' : 'Shotgun'],
    ['Modalidade', modality === 'doubles' ? 'Duplas' : 'Individual'],
    ['Marcação', scoringType === 'result_points' ? 'Pontos por resultado' : 'Tacadas'],
    ['Handicap', askHandicap ? 'Pedir' : 'Não pedir'],
    ['Categorias', modality === 'doubles' || scoringType === 'result_points' ? 'Fixas' : (selectedCategories.length ? `${selectedCategories.length} escolhida(s)` : '—')],
    ['Valor', fee || 'Grátis'],
    ['Inscrições até', fmtInput(registrationDeadline)],
  ];

  return (
    <div style={styles.container}>
      <style>{`@keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.5} }`}</style>
      <AdminNavMenu />
      <div style={{ maxWidth: 1180, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20 }}>

      {view === 'lista' ? (
        <>
          <header style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-end', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ fontSize: 13, color: theme.textMuted }}>Jogo</span>
              <h1 style={{ margin: 0, fontSize: 28, fontWeight: 700, letterSpacing: -0.4 }}>Torneios</h1>
            </div>
            <button type="button" onClick={() => { handleCancelEdit(); setView('form'); setStep(1); }} style={styles.btnPrimary}>
              + Novo torneio
            </button>
          </header>

          <div role="tablist" aria-label="Filtro" style={{ display: 'flex', alignSelf: 'flex-start', backgroundColor: theme.card, borderRadius: 10, padding: 4, gap: 4 }}>
            {[{ id: 'abertos', label: `Abertos (${abertos.length})` }, { id: 'concluidos', label: `Concluídos (${concluidos.length})` }].map(tb => (
              <button key={tb.id} role="tab" aria-selected={listTab === tb.id} onClick={() => setListTab(tb.id)}
                style={{ height: 34, padding: '0 14px', border: 'none', borderRadius: 7, fontSize: 13, cursor: 'pointer', backgroundColor: listTab === tb.id ? theme.cardLight : 'transparent', color: listTab === tb.id ? theme.textMain : theme.textMuted, fontWeight: listTab === tb.id ? 600 : 500 }}>
                {tb.label}
              </button>
            ))}
          </div>

          {listaAtual.length === 0 && (
            <div style={{ ...styles.card, alignItems: 'center', color: theme.textMuted, fontSize: 14 }}>
              {listTab === 'abertos' ? 'Nenhum torneio aberto. Crie o primeiro em "Novo torneio".' : 'Nenhum torneio concluído ainda.'}
            </div>
          )}

          {listaAtual.map(t => {
            const hoje = isToday(t.start_date) && t.status !== 'concluido';
            return (
              <div key={t.id} style={{ backgroundColor: theme.card, borderRadius: 14, padding: '16px 18px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 16 }}>
                <div style={{ flex: '1 1 320px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 16, fontWeight: 600 }}>{t.name}</span>
                    {hoje && <span style={{ backgroundColor: '#fbbf24', color: theme.bg, fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 999, animation: 'pulse 1.5s infinite' }}>Ao vivo</span>}
                    {t.status === 'concluido' && <span style={{ backgroundColor: theme.cardLight, color: theme.textSub, fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 999 }}>Concluído</span>}
                  </div>
                  <span style={{ fontSize: 13, color: theme.textMuted, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <LuCalendarDays size={14} aria-hidden /> {fmtBR(t.start_date)}
                    <span aria-hidden>·</span>
                    <LuMapPin size={14} aria-hidden /> {t.course_name || 'Local não definido'}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  <button type="button" onClick={() => navigate(`/tournament/${t.id}`)} style={{ ...styles.btnPrimary, height: 36, padding: '0 14px', fontSize: 13 }}>Gerenciar</button>
                  <button type="button" onClick={() => handleEditClick(t.id)} style={styles.btnGhost}>Editar</button>
                  <button type="button" onClick={() => navigate(`/leaderboard/${t.id}`)} style={styles.btnGhost}>Classificação</button>
                  <button type="button" onClick={() => handleCopyLink(t.id)} style={styles.btnGhost}><LuLink size={13} aria-hidden /> Link</button>
                  <button type="button" onClick={() => handleExport(t.id)} style={styles.btnGhost}>Excel</button>
                  <button type="button" onClick={() => handleToggleStatus(t.id, t.status)} style={styles.btnGhost}>{t.status === 'concluido' ? 'Reabrir' : 'Concluir'}</button>
                  <button type="button" onClick={() => handleDeleteTournament(t.id, t.name)} aria-label={`Excluir ${t.name}`} title="Excluir" style={{ ...styles.btnGhost, color: theme.dangerText, borderColor: '#7f1d1d' }}><LuTrash2 size={14} /></button>
                </div>
              </div>
            );
          })}
        </>
      ) : (
        <>
          <header style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <button type="button" onClick={handleCancelEdit} style={{ alignSelf: 'flex-start', background: 'none', border: 'none', color: theme.textMuted, fontSize: 13, cursor: 'pointer', padding: '4px 0' }}>← Torneios</button>
            <h1 style={{ margin: 0, fontSize: 28, fontWeight: 700, letterSpacing: -0.4 }}>{isEditing ? 'Editar torneio' : 'Novo torneio'}</h1>
          </header>

          <ol aria-label="Passos" style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {STEP_LABELS.map((label, i) => {
              const n = i + 1; const atual = n === step; const feito = n < step;
              return (
                <li key={label}>
                  <button type="button" onClick={() => goStep(n)} aria-current={atual ? 'step' : undefined}
                    style={{ height: 40, padding: '0 14px 0 6px', borderRadius: 999, fontSize: 14, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8, border: `1px solid ${atual ? theme.accent : theme.cardLight}`, backgroundColor: atual ? theme.card : 'transparent', color: atual ? theme.textMain : theme.textMuted, fontWeight: atual ? 600 : 500 }}>
                    <span style={{ width: 28, height: 28, borderRadius: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700, backgroundColor: atual || feito ? theme.accent : theme.cardLight, color: atual || feito ? '#052e16' : theme.textSub }}>{n}</span>
                    {label}
                  </button>
                </li>
              );
            })}
          </ol>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'flex-start' }}>
            <form onSubmit={onFormSubmit} style={{ flex: '999 1 480px', minWidth: 0, ...styles.card }}>
              {step === 1 && (
                <>
                  <div style={styles.sectionTitle}>Informações básicas</div>
          <div style={styles.formGrid}>
            <div style={styles.inputGroup}>
              <label style={styles.label}>NOME DO TORNEIO</label>
              <input style={styles.input} type="text" value={newTournamentName} onChange={e => setNewTournamentName(e.target.value)} required />
            </div>
            <div style={styles.inputGroup}>
              <label style={styles.label}>CAMPO DE GOLFE</label>
              <select style={styles.input} value={selectedCourseId} onChange={e => setSelectedCourseId(e.target.value)} required>
                <option value="">Selecione...</option>
                {courses.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.city ? `- ${c.city}/${c.state}` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div style={styles.inputGroup}>
              <label style={styles.label}>DATA E HORA (Horário de Brasília)</label>
              <input style={styles.input} type="datetime-local" value={newTournamentDate} onChange={e => setNewTournamentDate(e.target.value)} min={isEditing ? undefined : nowLocalInput()} max="2035-12-31T23:59" required />
            </div>
          </div>

          {/* Item 5 · commit 3 — MULTI-RODADA */}
          <div style={{ marginTop: '20px', padding: '14px', border: `1px solid ${theme.cardLight}`, borderRadius: '10px', backgroundColor: theme.bg }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', userSelect: 'none' }}>
              <input
                type="checkbox"
                checked={multiRound}
                onChange={e => toggleMultiRound(e.target.checked)}
                style={{ width: 18, height: 18, accentColor: theme.accent, cursor: 'pointer' }}
                aria-label="Torneio multi-rodada"
              />
              <span style={{ color: theme.textMain, fontWeight: 'bold', fontSize: 14 }}>Torneio multi-rodada</span>
              <span style={{ color: theme.textMuted, fontSize: 12 }}>
                (ex: sexta/sábado/domingo = R1/R2/R3)
              </span>
            </label>

            {multiRound && (
              <div style={{ marginTop: '14px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                  <span style={{ color: theme.textMuted, fontSize: 12 }}>
                    {rounds.length} rodada(s) — datas em ordem crescente, cada uma com seu campo
                  </span>
                  <button
                    type="button"
                    onClick={addRound}
                    disabled={rounds.length >= 10}
                    style={{
                      ...styles.btnAction,
                      backgroundColor: rounds.length >= 10 ? theme.cardLight : theme.info,
                      opacity: rounds.length >= 10 ? 0.5 : 1,
                    }}
                  >
                    + ADICIONAR RODADA
                  </button>
                </div>
                {rounds.map((r, idx) => (
                  <div key={idx} style={{
                    display: 'grid',
                    gridTemplateColumns: '60px 1fr 1fr 40px',
                    gap: '10px',
                    alignItems: 'center',
                    padding: '10px',
                    marginBottom: '8px',
                    backgroundColor: theme.card,
                    border: `1px solid ${theme.cardLight}`,
                    borderRadius: '8px',
                  }}>
                    <div style={{ color: theme.gold, fontWeight: 'bold', fontSize: 15 }}>R{r.round_number}</div>
                    <input
                      type="datetime-local"
                      value={r.round_date || ''}
                      onChange={e => updateRound(idx, { round_date: e.target.value })}
                      min={isEditing ? undefined : nowLocalInput()}
                      max="2035-12-31T23:59"
                      style={{ ...styles.input, padding: '10px', fontSize: 13 }}
                      aria-label={`Data e hora da R${r.round_number}`}
                      required
                    />
                    <select
                      value={r.course_id || ''}
                      onChange={e => updateRound(idx, { course_id: e.target.value })}
                      style={{ ...styles.input, padding: '10px', fontSize: 13 }}
                      aria-label={`Campo da R${r.round_number}`}
                      required
                    >
                      <option value="">Selecione o campo</option>
                      {courses.map(c => (
                        <option key={c.id} value={c.id}>
                          {c.name}{c.city ? ` — ${c.city}/${c.state}` : ''}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => removeRound(idx)}
                      disabled={rounds.length <= 2}
                      style={{
                        ...styles.btnAction,
                        backgroundColor: rounds.length <= 2 ? theme.cardLight : theme.danger,
                        opacity: rounds.length <= 2 ? 0.5 : 1,
                        padding: '8px',
                      }}
                      aria-label={`Remover R${r.round_number}`}
                      title={rounds.length <= 2 ? 'Mínimo 2 rodadas' : 'Remover esta rodada'}
                    >
                      <LuTrash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div style={{...styles.inputGroup, marginTop: '20px'}}>
            <label style={styles.label}>DESCRIÇÃO / REGRAS</label>
            <textarea style={styles.textarea} value={description} onChange={e => setDescription(e.target.value)} />
          </div>

                </>
              )}
              {step === 2 && (
                <>
                  <div style={styles.sectionTitle}>Formato do torneio</div>
          {/* Formato do torneio: define como os grupos saem do campo. Muda a UI
              do TournamentManager (buraco escolhível vs horário editável). */}
          <div style={{...styles.inputGroup, marginTop: '20px'}}>
            <label style={styles.label}>FORMATO DO TORNEIO</label>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              {[
                { value: 'shotgun',  label: 'Shotgun',  hint: 'Todos ao mesmo tempo, cada grupo em um buraco diferente' },
                { value: 'tee_time', label: 'Tee time', hint: 'Todos do buraco 1, em horários escalonados' },
              ].map(opt => {
                const active = format === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setFormat(opt.value)}
                    style={{
                      flex: 1, minWidth: 180,
                      padding: '14px', borderRadius: 8,
                      border: `1px solid ${active ? theme.accent : theme.cardLight}`,
                      backgroundColor: active ? theme.accent : theme.bg,
                      color: active ? '#000' : theme.textMuted,
                      cursor: 'pointer', textAlign: 'left',
                      fontWeight: active ? 800 : 600,
                    }}
                  >
                    <div style={{ fontSize: 14 }}>{opt.label}</div>
                    <div style={{ fontSize: 11, opacity: 0.85, marginTop: 4, fontWeight: 600 }}>{opt.hint}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Onda B · commit 3.8 — MODALIDADE (Individual vs Duplas) */}
          <div style={{ marginTop: '20px', padding: '14px', border: `1px solid ${theme.cardLight}`, borderRadius: '10px', backgroundColor: theme.bg }}>
            <label style={styles.label}>MODALIDADE</label>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: 8 }}>
              {[
                { value: 'individual', label: 'Individual', hint: 'Cada jogador tem seu próprio scorecard (formato padrão)' },
                { value: 'doubles',    label: 'Duplas',     hint: '2 jogadores compartilham 1 scorecard e 1 resultado por buraco' },
              ].map(opt => {
                const active = modality === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setModality(opt.value)}
                    style={{
                      flex: 1, minWidth: 200,
                      padding: '14px', borderRadius: 8,
                      border: `1px solid ${active ? theme.accent : theme.cardLight}`,
                      backgroundColor: active ? theme.accent : theme.bg,
                      color: active ? '#000' : theme.textMuted,
                      cursor: 'pointer', textAlign: 'left',
                      fontWeight: active ? 800 : 600,
                    }}
                  >
                    <div style={{ fontSize: 14 }}>{opt.label}</div>
                    <div style={{ fontSize: 11, opacity: 0.85, marginTop: 4, fontWeight: 600 }}>{opt.hint}</div>
                  </button>
                );
              })}
            </div>
            {modality === 'doubles' && (
              <div style={{ marginTop: 12, padding: '10px 12px', borderRadius: 8, backgroundColor: theme.card, color: theme.textMuted, fontSize: 12 }}>
                Depois de criar o torneio, cadastre as duplas na tela <strong style={{ color: theme.textMain }}>Duplas</strong> do menu admin do torneio. Auto-gerar flights vai distribuir 2 duplas por grupo (=4 jogadores).
              </div>
            )}
          </div>

          {/* Fase 2 · commit 2.3 — HANDICAP (pedir handicap ao entrar no grupo?) */}
          <div style={{ marginTop: '20px', padding: '14px', border: `1px solid ${theme.cardLight}`, borderRadius: '10px', backgroundColor: theme.bg }}>
            <label style={styles.label}>HANDICAP</label>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: 8 }}>
              {[
                { value: true,  label: 'Pedir handicap',    hint: 'Modal abre no lobby, jogador confirma handicap antes do scorecard. Habilita Net Score.' },
                { value: false, label: 'Nao pedir handicap', hint: 'Jogador entra direto no scorecard. Torneio so por Gross — sem ranking Net.' },
              ].map(opt => {
                const active = askHandicap === opt.value;
                return (
                  <button
                    key={String(opt.value)}
                    type="button"
                    onClick={() => setAskHandicap(opt.value)}
                    style={{
                      flex: 1, minWidth: 200,
                      padding: '14px', borderRadius: 8,
                      border: `1px solid ${active ? theme.accent : theme.cardLight}`,
                      backgroundColor: active ? theme.accent : theme.bg,
                      color: active ? '#000' : theme.textMuted,
                      cursor: 'pointer', textAlign: 'left',
                      fontWeight: active ? 800 : 600,
                    }}
                  >
                    <div style={{ fontSize: 14 }}>{opt.label}</div>
                    <div style={{ fontSize: 11, opacity: 0.85, marginTop: 4, fontWeight: 600 }}>{opt.hint}</div>
                  </button>
                );
              })}
            </div>
            {!askHandicap && (
              <div style={{ marginTop: 12, padding: '10px 12px', borderRadius: 8, backgroundColor: theme.card, color: theme.textMuted, fontSize: 12 }}>
                Sem handicap, o Leaderboard ranqueia so por Gross (abas Net podem aparecer se voce marcar categorias Net, mas o ranking usa gross e o "(HC XX)" some). A sugestao de tee por handicap tambem some do lobby.
              </div>
            )}
          </div>

          {/* Onda A · commit 5 — TIPO DE MARCAÇÃO (Tacadas vs Pontuação por Resultado) */}
          <div style={{ marginTop: '20px', padding: '14px', border: `1px solid ${theme.cardLight}`, borderRadius: '10px', backgroundColor: theme.bg }}>
            <label style={styles.label}>TIPO DE MARCAÇÃO</label>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: 8 }}>
              {[
                { value: 'strokes',        label: 'Tacadas',                hint: 'Ranking por menor soma de tacadas (formato padrão)' },
                { value: 'result_points',  label: 'Pontuação por Resultado', hint: 'Ranking por maior soma de pontos (Birdie=3, Par=2, etc)' },
              ].map(opt => {
                const active = scoringType === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setScoringType(opt.value)}
                    style={{
                      flex: 1, minWidth: 200,
                      padding: '14px', borderRadius: 8,
                      border: `1px solid ${active ? theme.accent : theme.cardLight}`,
                      backgroundColor: active ? theme.accent : theme.bg,
                      color: active ? '#000' : theme.textMuted,
                      cursor: 'pointer', textAlign: 'left',
                      fontWeight: active ? 800 : 600,
                    }}
                  >
                    <div style={{ fontSize: 14 }}>{opt.label}</div>
                    <div style={{ fontSize: 11, opacity: 0.85, marginTop: 4, fontWeight: 600 }}>{opt.hint}</div>
                  </button>
                );
              })}
            </div>

            {scoringType === 'result_points' && (
              <div style={{ marginTop: '14px' }}>
                <div style={{ color: theme.textMuted, fontSize: 12, marginBottom: 8 }}>
                  Pontos por resultado (aceita negativos). Aplicado a todas as rodadas deste torneio.
                  <br />
                  <span style={{ color: theme.textMuted }}>
                    Marque somente os tipos que este torneio vai aceitar — desmarcados somem do Scorecard e do editor de admin.
                  </span>
                </div>
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                  gap: '8px',
                }}>
                  {RESULT_KINDS.map(k => {
                    const enabled = !!resultKindEnabled[k];
                    return (
                      <label key={k} style={{
                        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px',
                        padding: '10px 12px',
                        backgroundColor: enabled ? theme.card : theme.bg,
                        border: `1px solid ${enabled ? theme.cardLight : theme.cardLight}`,
                        borderRadius: '8px',
                        cursor: 'pointer',
                        opacity: enabled ? 1 : 0.55,
                      }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <input
                            type="checkbox"
                            checked={enabled}
                            onChange={e => setResultKindEnabled(prev => ({ ...prev, [k]: e.target.checked }))}
                            style={{ accentColor: theme.accent, cursor: 'pointer', width: 16, height: 16 }}
                            aria-label={`Ativar ${RESULT_LABELS[k]}`}
                          />
                          <span style={{
                            color: enabled ? theme.textMain : theme.textMuted,
                            fontSize: 13, fontWeight: 600,
                          }}>{RESULT_LABELS[k]}</span>
                        </span>
                        <input
                          type="number"
                          step="1"
                          value={resultPoints[k] ?? ''}
                          disabled={!enabled}
                          onChange={e => setResultPoints(prev => ({ ...prev, [k]: e.target.value }))}
                          style={{
                            width: 64, padding: '6px 8px', textAlign: 'center',
                            borderRadius: 6, border: `1px solid ${theme.cardLight}`,
                            backgroundColor: theme.bg,
                            color: enabled ? theme.gold : theme.textMuted,
                            fontWeight: 'bold', fontSize: 14,
                            cursor: enabled ? 'text' : 'not-allowed',
                          }}
                          aria-label={`Pontos para ${RESULT_LABELS[k]}`}
                        />
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Bloco 1 · Commit 1.1 (2026-09-01): em result_points, esconde as
              categorias por handicap — Leaderboard mostra Masculino/Feminino
              hardcoded. Onda B · Commit 3.8: em doubles idem, mostra Livre/
              Masculina/Feminina/Mista derivadas dos generos dos jogadores. */}
          {modality === 'doubles' ? (
            <div style={{
              marginTop: '30px', padding: '14px', borderRadius: '10px',
              border: `1px solid ${theme.cardLight}`, backgroundColor: theme.bg,
              color: theme.textMuted, fontSize: 13,
            }}>
              <div style={{ color: theme.textMain, fontWeight: 700, marginBottom: 6 }}>
                Categorias
              </div>
              Torneio em Duplas usa 4 categorias fixas derivadas dos gêneros dos jogadores: <strong style={{ color: theme.textMain }}>Livre</strong> (todas), <strong style={{ color: theme.textMain }}>Masculina</strong> (2 homens), <strong style={{ color: theme.textMain }}>Feminina</strong> (2 mulheres), <strong style={{ color: theme.textMain }}>Mista</strong> (1+1). Sem cadastro manual.
            </div>
          ) : scoringType === 'result_points' ? (
            <div style={{
              marginTop: '30px', padding: '14px', borderRadius: '10px',
              border: `1px solid ${theme.cardLight}`, backgroundColor: theme.bg,
              color: theme.textMuted, fontSize: 13,
            }}>
              <div style={{ color: theme.textMain, fontWeight: 700, marginBottom: 6 }}>
                Categorias
              </div>
              Torneio de Pontuação por Resultado usa categorias fixas <strong style={{ color: theme.textMain }}>Masculino</strong> e <strong style={{ color: theme.textMain }}>Feminino</strong> no leaderboard, sem subdivisão por handicap.
            </div>
          ) : (
            <>
              <div style={{...styles.sectionTitle, marginTop: '30px'}}>Categorias</div>
              <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: '10px'}}>
                {defaultCategories.map(cat => (
                  <div key={cat} onClick={() => toggleCategory(cat)} style={{
                    padding: '12px', borderRadius: '8px', cursor: 'pointer', fontSize: '12px', textAlign: 'center', fontWeight: 'bold',
                    backgroundColor: selectedCategories.includes(cat) ? theme.accent : theme.bg,
                    color: selectedCategories.includes(cat) ? '#000' : theme.textMuted,
                    border: `1px solid ${theme.cardLight}`
                  }}>{cat}</div>
                ))}
              </div>

              {selectedCategories.filter(c => !defaultCategories.includes(c)).length > 0 && (
                <div style={{ marginTop: 14 }}>
                  <div style={{ fontSize: 12, color: theme.textMuted, marginBottom: 8 }}>Criadas para este torneio</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {selectedCategories.filter(c => !defaultCategories.includes(c)).map(cat => (
                      <span key={cat} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 36, padding: '0 6px 0 12px', borderRadius: 8, backgroundColor: theme.accent, color: '#000', fontSize: 12, fontWeight: 700 }}>
                        {cat}
                        <button type="button" onClick={() => toggleCategory(cat)} aria-label={`Remover ${cat}`} title="Remover"
                          style={{ width: 28, height: 28, border: 'none', borderRadius: 6, backgroundColor: 'transparent', color: '#000', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                          <LuX size={14} aria-hidden />
                        </button>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {!catForm ? (
                <button type="button" onClick={openCatForm}
                  style={{ marginTop: 14, height: 36, padding: '0 14px', borderRadius: 8, border: `1px solid ${theme.cardLight}`, backgroundColor: 'transparent', color: theme.textMain, fontSize: 13, fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <LuPlus size={14} aria-hidden /> Criar categoria
                </button>
              ) : (
                <div style={{ marginTop: 14, padding: 16, borderRadius: 10, border: `1px solid ${theme.cardLight}`, backgroundColor: theme.bg, display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: 14, color: theme.textMain }}>Nova categoria</strong>
                    <button type="button" onClick={() => setCatForm(null)} aria-label="Fechar"
                      style={{ width: 32, height: 32, border: 'none', borderRadius: 6, backgroundColor: 'transparent', color: theme.textMuted, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                      <LuX size={16} aria-hidden />
                    </button>
                  </div>

                  {[
                    { label: 'Gênero', key: 'gender', opts: [['M', 'Masculino'], ['F', 'Feminino'], ['L', 'Livre (todos)']] },
                    { label: 'Ranking por', key: 'net', opts: [[true, 'Net (desconta handicap)'], [false, 'Gross (tacadas)']] },
                  ].map(f => (
                    <div key={f.key}>
                      <div style={{ ...styles.label, marginBottom: 6 }}>{f.label}</div>
                      <div role="radiogroup" aria-label={f.label} style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {f.opts.map(([v, txt]) => {
                          const on = catForm[f.key] === v;
                          return (
                            <button key={String(v)} type="button" role="radio" aria-checked={on}
                              onClick={() => setCatForm({ ...catForm, [f.key]: v })}
                              style={{ height: 36, padding: '0 12px', borderRadius: 8, fontSize: 13, fontWeight: on ? 700 : 500, cursor: 'pointer',
                                border: `1px solid ${on ? theme.accent : theme.cardLight}`, backgroundColor: on ? theme.accentSoft : 'transparent', color: on ? theme.textMain : theme.textMuted }}>
                              {txt}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 10 }}>
                    <label style={styles.inputGroup}>
                      <span style={styles.label}>SIGLA</span>
                      <input style={styles.input} value={catForm.code} maxLength={12} placeholder={catForm.gender === 'F' ? 'F1' : catForm.gender === 'M' ? 'M1' : 'L1'}
                        onChange={e => setCatForm({ ...catForm, code: e.target.value })} />
                    </label>
                    <label style={styles.inputGroup}>
                      <span style={styles.label}>HANDICAP DE</span>
                      <input style={styles.input} value={catForm.min} inputMode="decimal" placeholder="0"
                        onChange={e => setCatForm({ ...catForm, min: e.target.value })} />
                    </label>
                    <label style={styles.inputGroup}>
                      <span style={styles.label}>ATÉ</span>
                      <input style={styles.input} value={catForm.max} inputMode="decimal" placeholder="16"
                        onChange={e => setCatForm({ ...catForm, max: e.target.value })} />
                    </label>
                  </div>

                  <div style={{ fontSize: 12, color: theme.textMuted, lineHeight: 1.5 }}>
                    Handicap em branco = vale para qualquer handicap. Se duas faixas se encostam (até 16 e de 16), quem tem exatamente 16 fica na de baixo.
                    <div style={{ marginTop: 6, color: theme.textMain }}>Vai aparecer como: <strong>{catDraftName()}</strong></div>
                  </div>

                  {catError && <div role="alert" style={{ fontSize: 13, color: theme.dangerText }}>{catError}</div>}

                  <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                    <button type="button" onClick={() => setCatForm(null)}
                      style={{ height: 36, padding: '0 14px', borderRadius: 8, border: `1px solid ${theme.cardLight}`, backgroundColor: 'transparent', color: theme.textMain, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
                      Cancelar
                    </button>
                    <button type="button" onClick={addCustomCategory}
                      style={{ height: 36, padding: '0 16px', borderRadius: 8, border: 'none', backgroundColor: theme.accent, color: '#000', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
                      Adicionar categoria
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

                </>
              )}
              {step === 3 && (
                <>
                  <div style={styles.sectionTitle}>Inscrição e pagamento</div>

          
          <div style={styles.formGrid}>
            <div style={styles.inputGroup}>
              <label style={styles.label}>VALOR DA INSCRIÇÃO</label>
              <input style={styles.input} type="text" inputMode="numeric" placeholder="R$ 0,00" value={fee} onChange={e => setFee(formatFeeBRL(e.target.value))} />
            </div>

            <div style={styles.inputGroup}>
              <label style={styles.label}>TIPO E CHAVE PIX</label>
              <select style={{...styles.input, marginBottom: '5px', fontWeight: 'bold', color: theme.gold}} value={pixKeyType} onChange={e => setPixKeyType(e.target.value)}>
                <option value="Chave Aleatória">Chave Aleatória</option>
                <option value="CPF">CPF</option>
                <option value="CNPJ">CNPJ</option>
                <option value="Celular">Celular</option>
                <option value="E-mail">E-mail</option>
                <option value="Copia e Cola">PIX Copia e Cola</option>
              </select>
              <textarea style={{...styles.textarea, minHeight: '60px'}} placeholder="Digite apenas a chave..." value={paymentInfo} onChange={e => setPaymentInfo(e.target.value)} />
            </div>
            
            <div style={styles.inputGroup}>
              <label style={styles.label}>WHATSAPP PARA COMPROVANTE</label>
              <input style={styles.input} type="text" value={whatsappContact} onChange={e => setWhatsappContact(e.target.value)} />
            </div>
            <div style={styles.inputGroup}>
              <label style={styles.label}>DATA LIMITE INSCRIÇÃO (Horário de Brasília)</label>
              <input style={styles.input} type="datetime-local" value={registrationDeadline} onChange={e => setRegistrationDeadline(e.target.value)} min={isEditing ? undefined : nowLocalInput()} max={newTournamentDate || "2035-12-31T23:59"} />
            </div>
          </div>

                </>
              )}
              {step === 4 && (
                <>
                  <div style={styles.sectionTitle}>Página do torneio</div>


          {/* Capa: só disponível em edição — precisa de tournament id pro upload */}
          <div style={{...styles.inputGroup, marginBottom: 20}}>
            <label style={styles.label}>IMAGEM DE CAPA (JPG/PNG/WebP até 3MB)</label>
            {isEditing ? (
              <div style={{display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap'}}>
                <label style={{display: 'inline-flex', alignItems: 'center', gap: 8, padding: '10px 14px', backgroundColor: theme.cardLight, color: theme.textMain, border: `1px solid ${theme.cardLight}`, borderRadius: 8, cursor: coverUploading ? 'wait' : 'pointer', fontWeight: 700, fontSize: 12}}>
                  <LuUpload size={13} />
                  {coverUploading ? 'Enviando...' : (coverImagePath ? 'Trocar capa' : 'Escolher capa')}
                  <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleCoverUpload} disabled={coverUploading} style={{display: 'none'}} />
                </label>
                {coverImagePath && (
                  <div style={{padding: 4, backgroundColor: '#fff', borderRadius: 6, display: 'inline-flex'}}>
                    <img src={mediaUrl(coverImagePath)} alt="Capa do torneio" style={{maxHeight: 80, maxWidth: 200, objectFit: 'contain'}} />
                  </div>
                )}
              </div>
            ) : (
              <div style={{padding: 12, backgroundColor: theme.bg, border: `1px dashed ${theme.cardLight}`, borderRadius: 8, color: theme.textMuted, fontSize: 12}}>
                Salve o torneio primeiro; depois edite pra adicionar a capa.
              </div>
            )}
          </div>

          <div style={styles.inputGroup}>
            <label style={styles.label}>SOBRE O EVENTO — subtítulo curto (max 500 chars)</label>
            <textarea style={{...styles.input, minHeight: 60, resize: 'vertical', fontFamily: 'inherit'}}
              maxLength={500} placeholder="Ex.: 3 dias de golfe no litoral norte, formato Shotgun com net e gross."
              value={eventSummary} onChange={e => setEventSummary(e.target.value)} />
            <div style={{textAlign: 'right', fontSize: 11, color: theme.textMuted, marginTop: 4}}>
              {eventSummary.length}/500
            </div>
          </div>

          <div style={styles.inputGroup}>
            <label style={styles.label}>INFORMAÇÕES DO TORNEIO</label>
            <textarea style={{...styles.input, minHeight: 90, resize: 'vertical', fontFamily: 'inherit'}}
              placeholder="Ex.: modalidade, tees, formato, dress code..."
              value={infoContent} onChange={e => setInfoContent(e.target.value)} />
          </div>

          <div style={styles.inputGroup}>
            <label style={styles.label}>PROGRAMAÇÃO</label>
            <textarea style={{...styles.input, minHeight: 90, resize: 'vertical', fontFamily: 'inherit'}}
              placeholder={"Ex.:\nSexta 08h — Prática\nSábado 07h — R1 shotgun\nDomingo 07h — R2 + premiação"}
              value={scheduleContent} onChange={e => setScheduleContent(e.target.value)} />
          </div>

          <div style={styles.inputGroup}>
            <label style={styles.label}>PREMIAÇÃO</label>
            <textarea style={{...styles.input, minHeight: 90, resize: 'vertical', fontFamily: 'inherit'}}
              placeholder="Ex.: 1º lugar R$500 + troféu · 2º R$300 · Longest Drive · Nearest to Pin..."
              value={prizesContent} onChange={e => setPrizesContent(e.target.value)} />
          </div>

          <div style={styles.inputGroup}>
            <label style={styles.label}>REGULAMENTO</label>
            <textarea style={{...styles.input, minHeight: 120, resize: 'vertical', fontFamily: 'inherit'}}
              placeholder="Regras específicas do torneio, critério de desempate, etc."
              value={rulesContent} onChange={e => setRulesContent(e.target.value)} />
          </div>

                  <div style={{ ...styles.sectionTitle, marginTop: 12 }}>Patrocinadores do torneio</div>

          <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '15px', alignItems: 'end'}}>
            <div style={styles.inputGroup}>
              <label style={styles.label}>NOME</label>
              <input style={styles.input} placeholder="Nome do Patrocinador" value={sponsorName} onChange={e => setSponsorName(e.target.value)} />
            </div>
            <div style={styles.inputGroup}>
              <label style={styles.label}>LOGO (PNG/JPG até 3MB)</label>
              <div style={{display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap'}}>
                <label style={{display: 'inline-flex', alignItems: 'center', gap: 8, padding: '10px 14px', backgroundColor: theme.cardLight, color: theme.textMain, border: `1px solid ${theme.cardLight}`, borderRadius: 8, cursor: sponsorUploading ? 'wait' : 'pointer', fontWeight: 700, fontSize: 12}}>
                  <LuUpload size={13} />
                  {sponsorUploading ? 'Enviando...' : (sponsorLogo ? 'Trocar' : 'Escolher arquivo')}
                  <input type="file" accept="image/*" onChange={handleSponsorLogoUpload} disabled={sponsorUploading} style={{display: 'none'}} />
                </label>
                {sponsorLogo && (
                  <div style={{display: 'flex', alignItems: 'center', gap: 6, padding: '4px 8px', backgroundColor: '#fff', borderRadius: 6}}>
                    <img src={mediaUrl(sponsorLogo)} alt="preview" style={{maxHeight: 32, maxWidth: 80, objectFit: 'contain'}} />
                    <button type="button" onClick={() => setSponsorLogo('')} title="Remover logo escolhido" style={{background: 'transparent', border: 'none', color: theme.danger, cursor: 'pointer', padding: 2, display: 'flex', alignItems: 'center'}}>
                      <LuX size={12} />
                    </button>
                  </div>
                )}
              </div>
            </div>
            <button type="button" onClick={handleAddSponsor} disabled={!sponsorName.trim()} style={{...styles.btnAction, backgroundColor: sponsorName.trim() ? theme.info : theme.cardLight, height: '45px', cursor: sponsorName.trim() ? 'pointer' : 'not-allowed', opacity: sponsorName.trim() ? 1 : 0.6}}>+ ADICIONAR</button>
          </div>
          {sponsors.length > 0 && (
            <div style={{display: 'flex', gap: '10px', marginTop: '15px', flexWrap: 'wrap'}}>
              {sponsors.map((s, idx) => (
                <div key={idx} style={{backgroundColor: theme.bg, padding: '5px 10px 5px 5px', borderRadius: '20px', border: `1px solid ${theme.cardLight}`, display: 'flex', alignItems: 'center', gap: '8px'}}>
                  {s.image_url && (
                    <div style={{width: 26, height: 26, borderRadius: '50%', backgroundColor: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flexShrink: 0}}>
                      <img src={mediaUrl(s.image_url)} alt={s.name} style={{maxWidth: '100%', maxHeight: '100%', objectFit: 'contain'}} />
                    </div>
                  )}
                  <span style={{fontSize: '12px'}}>{s.name}</span>
                  <button type="button" onClick={() => setSponsors(sponsors.filter((_, i) => i !== idx))} style={{background: 'none', border: 'none', color: theme.danger, cursor: 'pointer', fontWeight: 'bold'}}>X</button>
                </div>
              ))}
            </div>
          )}

                </>
              )}
              {step === 5 && (
                <>
                  <div style={styles.sectionTitle}>Revisar e {isEditing ? 'salvar' : 'publicar'}</div>
                  <div style={{ color: theme.textSub, fontSize: 14, lineHeight: 1.5, backgroundColor: theme.bg, borderRadius: 12, padding: 16 }}>
                    Confira o resumo ao lado. {isEditing ? 'As alterações aparecem na hora para os jogadores.' : 'Depois de publicar, o torneio aparece no app dos jogadores do clube. Para colocar a imagem de capa, edite o torneio depois de publicado.'}
                  </div>
                </>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, borderTop: `1px solid ${theme.cardLight}`, paddingTop: 18, marginTop: 6 }}>
                {step > 1
                  ? <button type="button" onClick={() => setStep(step - 1)} style={{ ...styles.btnGhost, height: 44, padding: '0 18px' }}>Voltar</button>
                  : <button type="button" onClick={handleCancelEdit} style={{ ...styles.btnGhost, height: 44, padding: '0 18px' }}>Cancelar</button>}
                <button type="submit" style={styles.btnPrimary}>
                  {step < 5 ? 'Continuar' : isEditing ? 'Salvar alterações' : 'Publicar torneio'}
                </button>
              </div>
            </form>

            <aside aria-label="Resumo" style={{ flex: '1 1 280px', backgroundColor: theme.card, borderRadius: 16, padding: 20, display: 'flex', flexDirection: 'column' }}>
              <span style={{ fontSize: 15, fontWeight: 600, marginBottom: 8 }}>Resumo</span>
              {resumo.map(([k, v]) => (
                <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 13, padding: '8px 0', borderTop: `1px solid ${theme.cardLight}` }}>
                  <span style={{ color: theme.textMuted }}>{k}</span>
                  <span style={{ fontWeight: 600, textAlign: 'right', overflowWrap: 'anywhere' }}>{v}</span>
                </div>
              ))}
            </aside>
          </div>
        </>
      )}
      </div>
    </div>
  );
}

export default Dashboard;