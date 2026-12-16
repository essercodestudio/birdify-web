import React, { useState, useContext, useEffect, useCallback, useRef } from 'react';
import { useBirdifyTheme } from "../hooks/useBirdifyTheme";
import { useNavigate, useLocation } from 'react-router-dom';
import api from '../services/api';
import { getUser } from '../services/authStorage';
import { ThemeContext } from '../App';
import { LuArrowLeft, LuTrophy, LuClock, LuCrown, LuPlay, LuInfo, LuX } from 'react-icons/lu';
import BackButton from '../components/BackButton';

function DailyTraining() {
  const navigate   = useNavigate();
  const location   = useLocation();
  // Aviso vindo do scorecard (treino cancelado, removido…) — 2026-12-15.
  const [notice, setNotice] = useState(location.state?.notice || null);
  // Limpa o aviso do histórico: F5 nesta tela não repete a mensagem.
  useEffect(() => {
    if (location.state?.notice) navigate(location.pathname, { replace: true, state: null });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const clubTheme  = useContext(ThemeContext);
  const loggedUser = getUser();

  const accent = clubTheme?.primary_color || '#22c55e';
  const birdTheme = useBirdifyTheme();
  const theme = { ...birdTheme, gold: birdTheme.goldText,
    bg: birdTheme.bg, card: birdTheme.card, cardLight: birdTheme.cardLight, accent,
     textMain: birdTheme.textMain, textMuted: birdTheme.textMuted, 
  };

  const [mode, setMode]                     = useState(null);
  // Pré-popula somente se status não for 'finalizado' — evita botão "Continuar" para treino morto.
  // Se status for 'finalizado' ou desconhecido, mostra "Verificando..." até o banco confirmar.
  const _stored   = JSON.parse(localStorage.getItem('activeTrainingGroup') || 'null');
  const _preGroup = (_stored?.id && (_stored?.status === 'aguardando' || _stored?.status === 'ativo'))
    ? { group_id: _stored.id, status: _stored.status || 'aguardando' }
    : null;
  const [currentGroup, setCurrentGroup]       = useState(_preGroup);
  const [isCheckingGroup, setIsCheckingGroup] = useState(true);
  const [lobbies, setLobbies]               = useState([]);
  const [lobbiesLoading, setLobbiesLoading] = useState(true);
  const [lobbiesError, setLobbiesError]     = useState(false);

  const [courses, setCourses]           = useState([]);
  const [courseId, setCourseId]         = useState('');
  const [startingHole, setStartingHole] = useState(1);
  const [createLoading, setCreateLoading] = useState(false);
  const [createError, setCreateError]   = useState('');

  const [joinState, setJoinState] = useState({});

  const pollRef      = useRef(null);
  const isCreatingRef = useRef(false);

  const checkCurrentGroup = useCallback(async () => {
    if (!loggedUser?.id) { setIsCheckingGroup(false); return; }
    try {
      const res = await api.get(`/training/current?user_id=${loggedUser.id}`);
      if (res.data.group_id) {
        setCurrentGroup(res.data);
      } else {
        setCurrentGroup(null);
        // Banco confirma: nenhum grupo ativo. Limpa resquícios de sessão anterior.
        const stored = localStorage.getItem('activeTrainingGroup');
        if (stored) {
          const parsed = JSON.parse(stored);
          localStorage.removeItem('activeTrainingGroup');
          if (parsed?.id) localStorage.removeItem(`training_hole_${parsed.id}`);
        }
      }
    } catch {
      // Falha de rede: mantém o estado pré-populado sem travar o fluxo
    } finally {
      setIsCheckingGroup(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fetchLobbies = useCallback(async () => {
    try {
      const uid = loggedUser?.id;
      const res = await api.get(`/training/lobbies${uid ? `?user_id=${uid}` : ''}`);
      setLobbies(Array.isArray(res.data) ? res.data : []);
      setLobbiesError(false);
    } catch {
      setLobbiesError(true);
    } finally {
      setLobbiesLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    checkCurrentGroup();
    fetchLobbies();
    pollRef.current = setInterval(() => {
      checkCurrentGroup();
      fetchLobbies();
    }, 5000);
    return () => clearInterval(pollRef.current);
  }, [checkCurrentGroup, fetchLobbies]);

  const loadCourses = async () => {
    if (courses.length > 0) return;
    try {
      const res  = await api.get('/courses');
      const list = res.data || [];
      setCourses(list);
      if (list.length > 0) setCourseId(list[0].id);
    } catch {
      setCreateError('Não foi possível carregar os campos. Tente novamente.');
    }
  };

  const handleCreate = async () => {
    // Ref guard: impede duplo clique antes da re-renderização desabilitar o botão
    if (isCreatingRef.current) return;
    if (!courseId) { setCreateError('Selecione um campo.'); return; }
    if (!loggedUser) { navigate('/login'); return; }

    // Se há grupo ativo no estado, navega direto em vez de tentar criar
    if (currentGroup?.group_id) {
      navigate(`/training-scorecard/${currentGroup.group_id}`);
      return;
    }

    isCreatingRef.current = true;
    setCreateLoading(true); setCreateError('');
    try {
      const res = await api.post('/training/create', {
        creator_id:    loggedUser.id,
        course_id:     Number(courseId),
        starting_hole: Number(startingHole),
      });
      localStorage.removeItem('activeTrainingGroup');
      navigate(`/training-scorecard/${res.data.groupId}`);
    } catch (err) {
      const status = err.response?.status;

      if (status === 409 || status === 400) {
        // Cache zombie: o banco sabe que o usuário já está em um treino.
        // Limpa o localStorage e navega para o treino correto.
        const stored = localStorage.getItem('activeTrainingGroup');
        if (stored) {
          const parsed = JSON.parse(stored);
          localStorage.removeItem('activeTrainingGroup');
          if (parsed?.id) localStorage.removeItem(`training_hole_${parsed.id}`);
        }
        try {
          const res = await api.get(`/training/current?user_id=${loggedUser.id}`);
          if (res.data.group_id) {
            setCurrentGroup(res.data);
            navigate(`/training-scorecard/${res.data.group_id}`);
            return;
          } else {
            setCurrentGroup(null);
          }
        } catch {}
      }

      setCreateError(err.response?.data?.message || 'Erro ao criar treino.');
      setCreateLoading(false);
    } finally {
      isCreatingRef.current = false;
    }
  };

  const updateJoin = (lobbyId, patch) =>
    setJoinState(prev => ({ ...prev, [lobbyId]: { ...prev[lobbyId], ...patch } }));

  const toggleJoinInput = (lobbyId) =>
    setJoinState(prev => ({
      ...prev,
      [lobbyId]: prev[lobbyId]?.open
        ? { open: false, code: '', loading: false, error: '' }
        : { open: true,  code: '', loading: false, error: '' },
    }));

  const handleJoin = async (lobby) => {
    if (!loggedUser) { navigate('/login'); return; }
    const code = (joinState[lobby.id]?.code || '').trim().toUpperCase();
    if (!code) { updateJoin(lobby.id, { error: 'Digite o código.' }); return; }
    updateJoin(lobby.id, { loading: true, error: '' });
    try {
      const res = await api.post('/training/join', { access_code: code, user_id: loggedUser.id });
      localStorage.removeItem('activeTrainingGroup');
      navigate(`/training-scorecard/${res.data.table.id}`);
    } catch (err) {
      updateJoin(lobby.id, { loading: false, error: err.response?.data?.message || 'Código inválido.' });
    }
  };

  const s = {
    container:    { padding: '20px 16px', backgroundColor: theme.bg, minHeight: '100vh', color: theme.textMain },
    inner:        { maxWidth: '480px', margin: '0 auto' },
    header:       { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px', paddingBottom: '16px', borderBottom: `1px solid ${theme.cardLight}` },
    btnBack:      { backgroundColor: 'transparent', color: theme.textMuted, border: 'none', padding: '8px 12px', minHeight: 44, borderRadius: '8px', fontWeight: 'bold', cursor: 'pointer', fontSize: '13px', display: 'inline-flex', alignItems: 'center', gap: '6px' },
    pageTitle:    { fontSize: '15px', fontWeight: 'bold', color: theme.textMain },
    sectionLabel: { color: theme.textMuted, fontSize: '11px', fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: '1.5px', marginBottom: '12px', marginTop: '24px' },
    btn:          { width: '100%', padding: '14px', borderRadius: '10px', border: 'none', fontWeight: 'bold', fontSize: '15px', cursor: 'pointer', marginBottom: '10px' },
    input:        { width: '100%', padding: '12px', borderRadius: '8px', border: `1px solid ${theme.cardLight}`, backgroundColor: theme.cardLight, color: theme.textMain, fontSize: '15px', boxSizing: 'border-box', marginBottom: '12px' },
    select:       { width: '100%', padding: '12px', borderRadius: '8px', border: `1px solid ${theme.cardLight}`, backgroundColor: theme.cardLight, color: theme.textMain, fontSize: '15px', boxSizing: 'border-box', marginBottom: '12px' },
    label:        { display: 'block', color: theme.textMuted, fontSize: '11px', fontWeight: 'bold', marginBottom: '5px', textTransform: 'uppercase', letterSpacing: '1px' },
    error:        { color: theme.danger, fontSize: '13px', textAlign: 'center', marginBottom: '10px' },
    card:         { backgroundColor: theme.card, borderRadius: '14px', padding: '18px', marginBottom: '10px', border: `1px solid ${theme.cardLight}` },
  };

  // ── Formulário de criação ──
  if (mode === 'create') {
    return (
      <div style={s.container}>
        <div style={s.inner}>
          <div style={s.header}>
            <button style={s.btnBack} onClick={() => { setMode(null); setCreateError(''); }}><LuArrowLeft size={15} /> VOLTAR</button>
            <span style={s.pageTitle}>Novo Grupo de Treino</span>
          </div>
          <div style={s.card}>
            <div style={{ color: theme.gold, fontSize: '18px', fontWeight: 'bold', textAlign: 'center', marginBottom: '20px' }}>
              Configurar Treino
            </div>
            {createError && <div style={s.error}>{createError}</div>}

            <label style={s.label}>Campo</label>
            <select style={s.select} value={courseId} onChange={e => setCourseId(e.target.value)}>
              {courses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            {courseId && (
              <a
                href={`/campo/${courseId}`}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: 'inline-block',
                  marginTop: 6,
                  marginBottom: 6,
                  color: theme.info,
                  fontSize: 13,
                  textDecoration: 'none',
                  fontWeight: 600,
                }}
              >
                Ver campo →
              </a>
            )}

            <label style={s.label}>Buraco de Saída</label>
            <select style={s.select} value={startingHole} onChange={e => setStartingHole(e.target.value)}>
              {Array.from({ length: 18 }, (_, i) => i + 1).map(h => (
                <option key={h} value={h}>Buraco {h}</option>
              ))}
            </select>

            <button style={{ ...s.btn, backgroundColor: theme.accent, color: '#000', marginTop: '8px' }}
              onClick={handleCreate} disabled={createLoading}>
              {createLoading ? 'Criando...' : 'Criar Treino'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── Tela principal do Lobby ──
  return (
    <div style={s.container}>
      <div style={s.inner}>

        {/* Header com botão Voltar */}
        <div style={s.header}>
          <BackButton fallback="/" />
          <span style={s.pageTitle}>Treino do Dia</span>
        </div>

        {notice && (
          <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 8px 10px 14px', marginBottom: 14, borderRadius: 12, backgroundColor: theme.card, border: `1px solid ${theme.cardLight}`, color: theme.textMain, fontSize: 14, textAlign: 'left' }}>
            <LuInfo size={18} aria-hidden style={{ flex: 'none', color: theme.textMuted }} />
            <span style={{ flex: 1 }}>{notice}</span>
            <button type="button" onClick={() => setNotice(null)} aria-label="Fechar aviso"
              style={{ flex: 'none', width: 36, height: 36, border: 'none', borderRadius: 8, backgroundColor: 'transparent', color: theme.textMuted, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
              <LuX size={16} aria-hidden />
            </button>
          </div>
        )}

        {/* Ranking CTA */}
        <button
          style={{ ...s.btn, backgroundColor: theme.gold, color: '#000', fontWeight: '900', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
          onClick={() => navigate('/training-leaderboard')}
        >
          <LuTrophy size={16} />
          VER RANKING DO DIA
        </button>

        {/* Verificando sessão — substitui "Criar" enquanto o banco confirma o estado */}
        {isCheckingGroup && !currentGroup && (
          <div style={{ ...s.btn, backgroundColor: theme.cardLight, color: theme.textMuted, cursor: 'default', textAlign: 'center', borderRadius: '12px', fontSize: '14px' }}>
            Verificando sessão...
          </div>
        )}

        {/* Recovery: partida ativa */}
        {currentGroup?.status === 'ativo' && (
          <button
            style={{ ...s.btn, backgroundColor: theme.accent, color: '#000', borderRadius: '8px', fontWeight: '900', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
            onClick={() => navigate(`/training-scorecard/${currentGroup.group_id}`)}
          >
            <LuPlay size={16} />
            Continuar Partida em Andamento
          </button>
        )}

        {/* Recovery: sala de espera */}
        {currentGroup?.status === 'aguardando' && (
          <button
            style={{ ...s.btn, backgroundColor: '#78350f', color: theme.gold, borderRadius: '8px', fontWeight: '900', border: `1px solid ${theme.gold}55`, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
            onClick={() => navigate(`/training-scorecard/${currentGroup.group_id}`)}
          >
            <LuClock size={16} />
            Acessar minha Sala de Espera
          </button>
        )}

        {/* Criar — só aparece após o banco confirmar que não há grupo ativo */}
        {!isCheckingGroup && !currentGroup && (
          <button
            style={{ ...s.btn, backgroundColor: theme.accent, color: '#000', borderRadius: '12px' }}
            onClick={() => { setMode('create'); loadCourses(); }}
          >
            + Criar Novo Treino
          </button>
        )}

        {/* Lista de lobbies abertos */}
        <div style={s.sectionLabel}>Treinos em Aberto</div>

        {lobbiesLoading && (
          <p style={{ color: theme.textMuted, textAlign: 'center', fontSize: '14px' }}>Carregando...</p>
        )}

        {lobbiesError && !lobbiesLoading && (
          <div style={{ ...s.card, textAlign: 'center', borderColor: theme.danger }}>
            <p style={{ color: theme.danger, fontSize: '14px', margin: '0 0 10px' }}>
              Falha ao carregar treinos.
            </p>
            <button
              onClick={fetchLobbies}
              style={{ background: 'none', border: `1px solid ${theme.accent}`, color: theme.accentText, borderRadius: '8px', padding: '6px 16px', cursor: 'pointer', fontWeight: 'bold', fontSize: '13px' }}
            >
              Tentar novamente
            </button>
          </div>
        )}

        {!lobbiesLoading && !lobbiesError && lobbies.length === 0 && (
          <div style={{ ...s.card, textAlign: 'center' }}>
            <p style={{ color: theme.textMuted, fontSize: '14px', margin: 0 }}>
              Nenhum treino aberto agora.<br />Crie o seu e convide atletas!
            </p>
          </div>
        )}

        {lobbies.map(lobby => {
          const isFull = lobby.player_count >= 4;
          const js     = joinState[lobby.id] || {};

          return (
            <div key={lobby.id} style={s.card}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' }}>
                <div>
                  <div style={{ fontWeight: 'bold', fontSize: '16px', color: theme.textMain }}>{lobby.group_name}</div>
                  <div style={{ fontSize: '12px', color: theme.textMuted, marginTop: '2px' }}>
                    {lobby.creator_name} · {lobby.course_name || 'Campo'}
                  </div>
                </div>
                <div style={{ fontSize: '13px', color: isFull ? theme.danger : theme.accent, fontWeight: 'bold', flexShrink: 0 }}>
                  {lobby.player_count}/4
                </div>
              </div>

              {lobby.players && lobby.players.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '12px' }}>
                  {lobby.players.map(p => (
                    <span key={p.id} style={{
                      padding: '3px 10px', borderRadius: '20px', fontSize: '12px', fontWeight: '600',
                      backgroundColor: theme.bg, color: theme.textMuted, border: `1px solid ${theme.cardLight}`,
                    }}>
                      {p.name}{lobby.creator_id === p.id ? <LuCrown size={11} style={{ marginLeft: 4, verticalAlign: 'text-top', color: theme.gold }} /> : null}
                    </span>
                  ))}
                </div>
              )}

              {!currentGroup && !js.open && (
                <button
                  disabled={isFull}
                  onClick={() => !isFull && toggleJoinInput(lobby.id)}
                  style={{
                    width: '100%', padding: '10px', borderRadius: '8px', border: 'none',
                    backgroundColor: isFull ? theme.cardLight : theme.accent,
                    color: isFull ? theme.textMuted : '#000',
                    fontWeight: 'bold', fontSize: '14px',
                    cursor: isFull ? 'not-allowed' : 'pointer',
                  }}
                >
                  {isFull ? 'Sala Lotada' : 'Entrar com Código'}
                </button>
              )}

              {!currentGroup && js.open && (
                <div>
                  {js.error && <div style={{ color: theme.danger, fontSize: '12px', marginBottom: '8px' }}>{js.error}</div>}
                  <input
                    autoFocus
                    placeholder="XXXXX"
                    maxLength={5}
                    value={js.code || ''}
                    onChange={e => updateJoin(lobby.id, { code: e.target.value.toUpperCase() })}
                    style={{
                      width: '100%', padding: '12px', borderRadius: '8px',
                      border: `2px solid ${theme.accent}`, backgroundColor: theme.bg,
                      color: theme.textMain, fontSize: '22px', textAlign: 'center',
                      textTransform: 'uppercase', letterSpacing: '6px', fontWeight: '900',
                      boxSizing: 'border-box', outline: 'none', marginBottom: '8px',
                    }}
                  />
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                      style={{ flex: 1, padding: '10px', borderRadius: '8px', border: 'none', backgroundColor: theme.cardLight, color: theme.textMain, fontWeight: 'bold', cursor: 'pointer' }}
                      onClick={() => toggleJoinInput(lobby.id)}
                    >Cancelar</button>
                    <button
                      disabled={js.loading}
                      onClick={() => handleJoin(lobby)}
                      style={{ flex: 2, padding: '10px', borderRadius: '8px', border: 'none', backgroundColor: theme.accent, color: '#000', fontWeight: 'bold', cursor: 'pointer', opacity: js.loading ? 0.7 : 1 }}
                    >{js.loading ? 'Entrando...' : 'Confirmar'}</button>
                  </div>
                </div>
              )}

              {currentGroup && (
                <div style={{ padding: '8px 12px', backgroundColor: theme.bg, borderRadius: '8px', fontSize: '12px', color: theme.textMuted, textAlign: 'center' }}>
                  Você já está em um treino ativo
                </div>
              )}
            </div>
          );
        })}

        <div style={{ height: '40px' }} />
      </div>
    </div>
  );
}

export default DailyTraining;
