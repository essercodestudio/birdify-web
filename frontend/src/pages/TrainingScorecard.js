import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useBirdifyTheme } from "../hooks/useBirdifyTheme";
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import api from '../services/api';
import syncService from '../services/syncService';
import { getIncompleteEntries, formatIncompleteSummary } from '../utils/scoreCompleteness';
import { getUser } from '../services/authStorage';
import { socket } from '../services/socket';
import { useClub } from '../context/ClubContext';
import { LuArrowLeft, LuTrophy, LuCopy, LuTrash2, LuLogOut, LuCircleCheck, LuCheck, LuPencil, LuEye, LuClipboardList, LuTriangleAlert } from 'react-icons/lu';
import ScorecardHeader from '../components/scorecard/ScorecardHeader';
import HoleStrip from '../components/scorecard/HoleStrip';
import HoleHero from '../components/scorecard/HoleHero';
import PlayerScoreRow from '../components/scorecard/PlayerScoreRow';
import HoleNavBar from '../components/scorecard/HoleNavBar';
import TeeSuggestionChip from '../components/TeeSuggestionChip';
import AddPartners from '../components/AddPartners';
import BackButton from '../components/BackButton';

const holeBoxStyle = (theme, strokes, par) => {
  const s = Number(strokes), p = Number(par) || 4;
  if (!s) return { bg: 'rgba(51,65,85,0.5)', color: theme.textMuted, border: theme.cardLight };
  const diff = s - p;
  if (s === 1 || diff <= -2) return { bg: 'rgba(234,179,8,0.18)',   color: theme.goldText, border: theme.gold };
  if (diff === -1)            return { bg: 'rgba(74,222,128,0.15)',  color: theme.successText, border: theme.successText };
  if (diff === 0)             return { bg: 'rgba(203,213,225,0.07)', color: theme.textSub, border: theme.border };
  return                             { bg: 'rgba(239,68,68,0.15)',   color: theme.dangerText, border: theme.danger };
};

function TrainingScorecard() {
  const { groupId: routeGroupId } = useParams();
  const navigate                  = useNavigate();
  const location                  = useLocation();
  const { club }                  = useClub();

  const returnHole = location.state?.returnHole || null;

  // F5 preserva a URL, mas se por algum motivo o parâmetro faltar, lê do localStorage.
  // Só navega para /daily-training se realmente não houver ID de lugar nenhum.
  const groupId = routeGroupId
    || JSON.parse(localStorage.getItem('activeTrainingGroup') || 'null')?.id?.toString()
    || null;

  const sessionKey = groupId ? `birdify_viewed_hole_${groupId}` : null;

  // Sai do treino e limpa tudo que faria a tela "voltar" para ele (2026-12-15).
  // replace: o botão Voltar do navegador não reabre o treino encerrado.
  // `notice` aparece no topo do Treino do dia (sem alert).
  const leftRef = useRef(false);
  const leaveTraining = useCallback((notice) => {
    if (leftRef.current) return;
    leftRef.current = true;
    const saved = JSON.parse(localStorage.getItem('activeTrainingGroup') || 'null');
    if (!saved || String(saved.id) === String(groupId)) localStorage.removeItem('activeTrainingGroup');
    localStorage.removeItem(`training_snap_${groupId}`);
    localStorage.removeItem(`training_hole_${groupId}`);
    if (sessionKey) sessionStorage.removeItem(sessionKey);
    navigate('/daily-training', { replace: true, state: notice ? { notice } : undefined });
  }, [groupId, sessionKey, navigate]);

  const [group, setGroup]               = useState(null);
  const [players, setPlayers]           = useState([]);
  const [groupStatus, setGroupStatus]   = useState('aguardando');
  const [holesData, setHolesData]       = useState([]);
  const [slotMap, setSlotMap]           = useState({ white: null, yellow: null, blue: null, red: null });
  const [currentHole, setCurrentHole]   = useState(() => {
    if (!sessionKey) return 1;
    const stored = parseInt(sessionStorage.getItem(sessionKey), 10);
    return (stored >= 1 && stored <= 18) ? stored : 1;
  });
  const [scores, setScores]             = useState({});
  const [playedHoles, setPlayedHoles]   = useState([1]);
  const [showSummary, setShowSummary]   = useState(false);
  const [isReviewMode, setIsReviewMode] = useState(false);
  const [isLoading, setIsLoading]       = useState(true);
  const [isCreator, setIsCreator]       = useState(false);
  const [expandedPlayer, setExpandedPlayer] = useState(null);

  const [fetchError, setFetchError]   = useState(false);
  const [isFinishing, setIsFinishing] = useState(false);

  // Handicaps declarados antes de iniciar (mesmo modelo do torneio):
  // o criador preenche o HC de cada atleta; alimenta NET e categorias do ranking.
  const [showHcModal, setShowHcModal] = useState(false);
  const [hcValues, setHcValues] = useState({});
  const [hcSaving, setHcSaving] = useState(false);
  const [askHandicap, setAskHandicap] = useState(true);
  const [offlineMode, setOfflineMode] = useState(false);
  const [teeRules, setTeeRules] = useState([]);
  const [syncStatus, setSyncStatus] = useState({ online: true, pending: 0, syncing: false });

  // Timers de debounce por chave "userId-holeNumber"
  const saveTimers         = useRef({});
  // Ref estável para fetchData (evita stale closure nos listeners de socket)
  const fetchDataRef       = useRef(null);
  const isCreatorRef       = useRef(false);
  // Previne duplo clique no botão Finalizar
  const isFinishingRef     = useRef(false);
  // Espelho do groupStatus para uso dentro de closures de socket (sem stale closure)
  const groupStatusRef     = useRef('aguardando');
  // Garante que currentHole é calculado apenas na montagem inicial — não reage a fetchData subsequentes
  const holeInitializedRef = useRef(false);
  // Lock unificado: bloqueia +/- E ◀/▶ durante a transição de buraco (mesmo que
  // seja sync agora, cobre eventual re-entrada). useRef (não useState) porque a
  // mudança precisa ser síncrona — batching poderia deixar dois cliques do mesmo
  // tick passarem, abrindo janela pra gravar no buraco errado.
  const busyRef            = useRef(false);
  // Timestamp local do último toque por "userId-holeNumber". Usado pra descartar
  // broadcasts de socket obsoletos: se o servidor emitir um score_saved cujo
  // savedAt é anterior ao último toque local dessa chave, o valor local é mais
  // recente e o broadcast é ignorado (senão o valor "pisca" pra trás).
  const lastLocalTouchAt   = useRef({});

  const accent = club?.primary_color || '#22c55e';
  const birdTheme = useBirdifyTheme();
  const theme  = { ...birdTheme, gold: birdTheme.goldText, accent };

  // Redireciona se não houver groupId de forma alguma (efeito — não pode ser síncrono no render)
  useEffect(() => {
    if (!groupId) navigate('/daily-training', { replace: true });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Hidratação do scorecard a partir do banco ──
  // Scores e holesData são sempre atualizados. currentHole só é calculado na montagem inicial
  // (holeInitializedRef) para não reagir a fetchData subsequentes disparados por socket.
  const loadScorecardData = useCallback(async (savedGroup, allPlayers, scoresRaw, cachedCourse) => {
    // Sempre atualiza holesData e scores (fontes de verdade contínuas)
    if (cachedCourse) {
      // Sem sinal (2026-12-15): buracos guardados da última carga.
      setHolesData(cachedCourse.holes || []);
      if (cachedCourse.slotMap) setSlotMap(cachedCourse.slotMap);
    } else if (savedGroup.course_id) {
      const [holesRes, mapRes] = await Promise.all([
        api.get(`/courses/${savedGroup.course_id}/holes`),
        api.get(`/courses/${savedGroup.course_id}/yard-slot-map`).catch(() => ({ data: null })),
      ]);
      setHolesData(holesRes.data);
      if (mapRes.data) setSlotMap(mapRes.data);
      try {
        localStorage.setItem(`training_course_${savedGroup.course_id}`,
          JSON.stringify({ holes: holesRes.data, slotMap: mapRes.data || null }));
      } catch (_) { /* sem espaço: segue sem cópia offline */ }
    }

    const scoresMap = {};
    scoresRaw.forEach(s => { scoresMap[`${s.user_id}-${s.hole_number}`] = s.strokes; });
    // Overlay offline-first: itens da fila do syncService ainda não confirmados pelo
    // servidor (pending/syncing/failed) sobrepõem o que veio do GET. Sem isso, um
    // refetch (socket, F5, join de outro atleta) apagava scores marcados offline —
    // era o cerne do bug de perda de dados relatado em uso real.
    const pendingOverlay = {};
    syncService.getPendingItems(item =>
      item.endpoint === '/training/score'
      && Number(item.payload?.group_id) === Number(savedGroup.id)
    ).forEach(item => {
      const p = item.payload;
      pendingOverlay[`${p.user_id}-${p.hole_number}`] = p.strokes;
    });
    // prev vem por último pra preservar cliques ainda no debounce (só criador marca,
    // então prev == versão local mais fresca; nunca há dado stale de outro autor).
    setScores(prev => ({ ...scoresMap, ...pendingOverlay, ...prev }));

    // Guard: currentHole e playedHoles só são definidos uma vez por montagem
    if (holeInitializedRef.current) return;

    const startHole = savedGroup.starting_hole || 1;

    const buildHistory = (from, to) => {
      const h = [];
      if (from <= to) { for (let i = from; i <= to; i++) h.push(i); }
      else { for (let i = from; i <= 18; i++) h.push(i); for (let i = 1; i <= to; i++) h.push(i); }
      return h;
    };

    const maxHoleWithScore = scoresRaw.reduce(
      (max, s) => (Number(s.strokes) > 0 ? Math.max(max, Number(s.hole_number)) : max),
      0
    );
    const fallbackNext = maxHoleWithScore > 0 ? Math.min(maxHoleWithScore + 1, 18) : startHole;

    // Prioridade 1: returnHole — voltando do Leaderboard com buraco exato
    if (returnHole >= 1 && returnHole <= 18) {
      holeInitializedRef.current = true;
      sessionStorage.setItem(sessionKey, returnHole);
      setPlayedHoles(buildHistory(startHole, Math.max(returnHole, fallbackNext)));
      setCurrentHole(returnHole);
      return;
    }

    // Prioridade 2: sessionHole — F5 mantém exatamente onde o usuário estava
    const sessionHole = parseInt(sessionStorage.getItem(sessionKey), 10);
    if (sessionHole >= 1 && sessionHole <= 18) {
      holeInitializedRef.current = true;
      setPlayedHoles(buildHistory(startHole, Math.max(sessionHole, fallbackNext)));
      setCurrentHole(sessionHole);
      return;
    }

    // Prioridade 3: fallback — primeira abertura sem sessionStorage válido.
    // Guard sempre travado: currentHole já está correto via useState lazy.
    // Scores continuam chegando via socket (setScores acima do guard) independentemente.
    // Quando maxHoleWithScore === 0, fallbackNext === startHole — comportamento idêntico ao anterior.
    holeInitializedRef.current = true;
    sessionStorage.setItem(sessionKey, fallbackNext);
    setPlayedHoles(buildHistory(startHole, fallbackNext));
    setCurrentHole(fallbackNext);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupId]);

  const fetchData = useCallback(async () => {
    try {
      const [groupData, scoresData] = await Promise.all([
        api.get(`/training/group/${groupId}`),
        api.get(`/training/scores/${groupId}`),
      ]);

      // Grupo não encontrado (deletado ou expirado): limpa cache zombie e retorna ao lobby.
      // Erro de rede real cai no catch e mostra tela de retry.
      if (!groupData.data?.id) {
        leaveTraining('Este treino não está mais disponível.');
        return;
      }

      setFetchError(false);

      const status = groupData.data.status || 'aguardando';

      // Treino cancelado (F5, Voltar, favorito ou evento de socket perdido):
      // nunca reabre o scorecard.
      if (status === 'cancelado') {
        leaveTraining('Este treino foi cancelado.');
        return;
      }
      // Quem foi removido da sala (ou nunca esteve nela) não fica vendo a sala.
      const me = getUser();
      const participantes = groupData.data.players || [];
      if (me && status !== 'finalizado' && !participantes.some(p => Number(p.id) === Number(me.id))) {
        leaveTraining('Você não está mais neste treino.');
        return;
      }

      let savedGroup = JSON.parse(localStorage.getItem('activeTrainingGroup') || 'null');
      if (!savedGroup || savedGroup.id !== Number(groupId)) {
        savedGroup = {
          id:            groupData.data.id,
          creator_id:    groupData.data.creator_id,
          course_id:     groupData.data.course_id,
          group_name:    groupData.data.group_name,
          access_code:   groupData.data.access_code,
          starting_hole: groupData.data.starting_hole || 1,
          status,
        };
        localStorage.setItem('activeTrainingGroup', JSON.stringify(savedGroup));
      } else if (savedGroup.status !== status) {
        savedGroup = { ...savedGroup, status };
        localStorage.setItem('activeTrainingGroup', JSON.stringify(savedGroup));
      }

      const loggedUser = getUser();
      setIsCreator(!!(loggedUser && loggedUser.id === savedGroup.creator_id));
      setGroup(savedGroup);

      setGroupStatus(status);
      setPlayers(groupData.data.players || []);
      // Admin do clube pode desligar o pedido de handicap (2026-12-15).
      setAskHandicap(groupData.data.ask_handicap !== false);

      // Grupo finalizado: libera o slot — DailyTraining já pode criar novo treino
      if (status === 'finalizado') {
        localStorage.removeItem('activeTrainingGroup');
        localStorage.removeItem(`training_hole_${groupId}`);
      }

      if (status === 'ativo' || status === 'finalizado') {
        await loadScorecardData(savedGroup, groupData.data.players || [], scoresData.data);
      }
      setOfflineMode(false);
      // Cópia para abrir sem sinal (F5 ou app reaberto no meio da partida).
      if (status === 'ativo') {
        try {
          localStorage.setItem(`training_snap_${groupId}`, JSON.stringify({
            group: savedGroup, status, players: groupData.data.players || [],
            ask_handicap: groupData.data.ask_handicap !== false, scores: scoresData.data,
          }));
        } catch (_) { /* sem espaço */ }
      } else {
        localStorage.removeItem(`training_snap_${groupId}`);
      }
    } catch (err) {
      const code = err.response?.status;
      // Sem sinal e com cópia guardada: abre o cartão e segue marcando offline.
      if (!err.response) {
        try {
          const snap = JSON.parse(localStorage.getItem(`training_snap_${groupId}`) || 'null');
          const course = snap && JSON.parse(localStorage.getItem(`training_course_${snap.group.course_id}`) || 'null');
          if (snap && course) {
            const me = getUser();
            setIsCreator(!!(me && Number(me.id) === Number(snap.group.creator_id)));
            setGroup(snap.group);
            setPlayers(snap.players);
            setAskHandicap(snap.ask_handicap);
            setGroupStatus(snap.status);
            await loadScorecardData(snap.group, snap.players, snap.scores || [], course);
            setFetchError(false);
            setOfflineMode(true);
            return;
          }
        } catch (_) { /* cópia inválida: cai na tela de erro */ }
      }
      if (code === 404 || code === 403) {
        leaveTraining('Este treino não está mais disponível.');
        return;
      }
      console.error('Erro ao carregar treino:', err);
      setFetchError(true);
    } finally {
      setIsLoading(false);
    }
 }, [groupId, loadScorecardData, leaveTraining]);

  // Mantém refs sempre atualizadas para uso dentro de listeners de socket
  useEffect(() => { fetchDataRef.current = fetchData; }, [fetchData]);
  useEffect(() => { groupStatusRef.current = groupStatus; }, [groupStatus]);
  useEffect(() => { isCreatorRef.current = isCreator; }, [isCreator]);

  // Carga inicial
  useEffect(() => { fetchData(); }, [fetchData]);

  // Regras de tee do campo (alimentam o chip de sugestão no modal de handicaps).
  // Falha silenciosa NA UI (sem regras = feature simplesmente não aparece), mas
  // console.warn pra rastrear erro real de rede/500 se algo quebrar em prod.
  useEffect(() => {
    const courseId = group?.course_id;
    if (!courseId) return;
    let cancelled = false;
    api.get(`/courses/${courseId}/tee-rules`)
      .then(res => { if (!cancelled) setTeeRules(res.data?.rules || []); })
      .catch(err => {
        if (cancelled) return;
        console.warn('[tee-rules] falha ao carregar regras do campo:', err?.response?.status, err?.message);
        setTeeRules([]);
      });
    return () => { cancelled = true; };
  }, [group?.course_id]);

  // ── Socket.io: tempo real ──
  useEffect(() => {
    let active = true;

    // Só conecta se ainda não está conectado — evita dupla tentativa no StrictMode
    if (!socket.connected) socket.connect();
    socket.emit('join:training', groupId);

    // Reconectou (celular bloqueado, rede caiu): entra de novo na sala e
    // recarrega — eventos perdidos (cancelado, finalizado) não deixam tela velha.
    const onConnect = () => {
      if (!active) return;
      socket.emit('join:training', groupId);
      fetchDataRef.current?.();
    };

    const onScoreSaved = ({ user_id, hole_number, strokes, savedAt }) => {
      if (!active) return;
      const key = `${user_id}-${hole_number}`;
      // Se o toque local nesta mesma chave é mais recente que o broadcast, o
      // evento chegou fora de ordem (segundo POST respondeu antes do primeiro
      // via websocket, ou eco atrasado depois de novo clique). Ignora — o
      // próximo save vai emitir um broadcast mais novo que carrega o valor certo.
      const localTouch = lastLocalTouchAt.current[key] || 0;
      if (savedAt && localTouch && savedAt < localTouch) {
        return;
      }
      setScores(prev => ({ ...prev, [key]: strokes }));
    };

    const onPlayerJoined = () => {
      if (!active) return;
      api.get(`/training/group/${groupId}`)
        .then(res => {
          if (!active) return;
          const list = res.data.players || [];
          const me = getUser();
          if (me && !list.some(p => Number(p.id) === Number(me.id))) {
            leaveTraining('Você foi removido do treino.');
            return;
          }
          setPlayers(list);
        })
        .catch((err) => {
          // 403/404: a sala não é mais dele (removido) ou deixou de existir.
          const code = err.response?.status;
          if (code === 403 || code === 404) leaveTraining('Você foi removido do treino.');
        });
    };

    const onStarted = () => {
      if (!active) return;
      setGroupStatus('ativo');
      fetchDataRef.current?.();
    };

    // Não chama fetchData se o criador já finalizou localmente: evita race condition
    // onde o banco ainda retorna 'ativo' e reverte o componente para FASE 2.
    const onFinished = () => {
      if (!active) return;
      setGroupStatus('finalizado');
      if (groupStatusRef.current !== 'finalizado') {
        fetchDataRef.current?.();
      }
    };

    // Criador cancelou o treino no meio da partida — tira todos da tela sem F5.
    // Quem disparou (o próprio criador) já foi redirecionado no handler local;
    // este listener cobre os participantes que estão vendo o scorecard.
    const onCancelled = () => {
      if (!active) return;
      // Quem cancelou (inclusive em outra aba) não recebe o aviso.
      leaveTraining(isCreatorRef.current ? null : 'O marcador cancelou este treino.');
    };

    socket.on('connect',                onConnect);
    socket.on('training:score_saved',   onScoreSaved);
    socket.on('training:player_joined', onPlayerJoined);
    socket.on('training:player_left',   onPlayerJoined);
    socket.on('training:started',       onStarted);
    socket.on('training:finished',      onFinished);
    socket.on('training:cancelled',     onCancelled);

    return () => {
      active = false;
      socket.off('connect',                onConnect);
      socket.off('training:score_saved',   onScoreSaved);
      socket.off('training:player_joined', onPlayerJoined);
      socket.off('training:player_left',   onPlayerJoined);
      socket.off('training:started',       onStarted);
      socket.off('training:finished',      onFinished);
      socket.off('training:cancelled',     onCancelled);
      socket.emit('leave:training', groupId);
      // ⚠️ NÃO desconectar: socket é singleton — disconnect aqui cancela o handshake WSS
      // Ao sair do scorecard, dispara os timers pendentes → enqueue (a fila do
      // syncService persiste em localStorage e é drenada ao voltar/reconectar).
      Object.entries(saveTimers.current).forEach(([key, timerId]) => {
        clearTimeout(timerId);
        const [uid, hNum] = key.split('-');
        const s = scores[key];
        if (s > 0) enqueueScore(uid, hNum, s);
      });
      saveTimers.current = {};
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupId]);

  // Inscreve no syncService pra alimentar o pill "Aguardando Conexão"
  useEffect(() => {
    syncService.bootstrap();
    // Só as tacadas DESTE treino contam para "sincronizando" e para liberar o finalizar.
    return syncService.subscribe(setSyncStatus, (item) =>
      item.endpoint === '/training/score' && Number(item.payload?.group_id) === Number(groupId));
  }, [groupId]);

  // Servidor recusou uma tacada deste treino (ex.: foi cancelado/encerrado em
  // outro aparelho): recarrega para mostrar o estado real.
  useEffect(() => {
    const onRejected = (e) => {
      const it = e.detail;
      if (it?.endpoint === '/training/score' && Number(it.payload?.group_id) === Number(groupId)) {
        fetchDataRef.current?.();
      }
    };
    window.addEventListener('birdify:sync-rejected', onRejected);
    return () => window.removeEventListener('birdify:sync-rejected', onRejected);
  }, [groupId]);

  // Voltou para o app (tela desbloqueada, troca de aba): confere o estado no
  // servidor — evento de socket perdido nesse meio-tempo não deixa tela velha.
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') fetchDataRef.current?.(); };
    const onOnline = () => fetchDataRef.current?.();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  // ── Ações do Lobby ──
  // Passo 1: INICIAR TREINO abre o modal de handicaps com os atletas da sala
  const openHandicapModal = () => {
    if (!isCreator) return;
    // Clube sem handicap: começa direto, sem modal.
    if (!askHandicap) { handleStartTraining({ skipHandicaps: true }); return; }
    const initial = {};
    players.forEach(p => {
      initial[p.id] = p.handicap > 0 ? String(p.handicap) : '';
    });
    setHcValues(initial);
    setShowHcModal(true);
  };

  // Passo 2: confirma handicaps -> salva -> inicia o treino
  const handleStartTraining = async ({ skipHandicaps = false } = {}) => {
    if (!isCreator || hcSaving) return;

    if (!skipHandicaps) for (const p of players) {
      const v = hcValues[p.id];
      if (v === '' || v === undefined || isNaN(parseFloat(v))) {
        alert(`Por favor, insira o handicap de ${p.name}`);
        return;
      }
    }

    setHcSaving(true);
    try {
      if (!skipHandicaps) {
        await api.post('/training/save-handicaps', {
          group_id: Number(groupId),
          players_data: players.map(p => ({ user_id: p.id, handicap: parseFloat(hcValues[p.id]) })),
        });
      }
      await api.post('/training/start', { group_id: Number(groupId) });
      setShowHcModal(false);
      setGroupStatus('ativo');
      // onStarted socket listener calls fetchData — não duplicar aqui para evitar race condition
    } catch (err) {
      alert(err.response?.data?.error || err.response?.data?.message || 'Erro ao iniciar treino.');
    } finally {
      setHcSaving(false);
    }
  };

  // Aceita cancelar em FASE 1 (sala de espera) OU FASE 2 (partida em andamento).
  // Mensagem de confirmação diferente por fase — cancelar durante jogo perde
  // tacadas do dia, então avisa explicitamente. Drena timers pendentes antes
  // pra não deixar enqueue solto tentando gravar em grupo já cancelado.
  const handleCancel = async () => {
    if (!isCreator) return;
    const emAndamento = groupStatus === 'ativo';
    const msg = emAndamento
      ? 'Excluir este treino em andamento? Todas as tacadas registradas serão descartadas e os atletas serão desconectados. Esta ação não pode ser desfeita.'
      : 'Cancelar o treino? Todos os atletas serão removidos da sala.';
    if (!window.confirm(msg)) return;
    try {
      if (emAndamento) flushAllPendingTimers();
      const loggedUser = getUser();
      await api.post('/training/cancel', { group_id: Number(groupId), creator_id: loggedUser?.id });
      leaveTraining('Treino cancelado.');
    } catch (err) {
      alert(err.response?.data?.message || 'Erro ao cancelar treino.');
    }
  };

  const handleLeave = async () => {
    if (isCreator) return;
    if (!window.confirm('Sair do grupo?')) return;
    try {
      const loggedUser = getUser();
      await api.post('/training/leave', { group_id: Number(groupId), user_id: loggedUser?.id });
      localStorage.removeItem('activeTrainingGroup');
      localStorage.removeItem(`training_hole_${groupId}`);
      sessionStorage.removeItem(sessionKey);
      navigate('/daily-training', { replace: true });
    } catch (err) {
      alert(err.response?.data?.message || 'Erro ao sair do grupo.');
    }
  };

  // ── Scorecard ativo ──
  const currentHoleData = holesData.find(
    h => Number(h.hole_number) === Number(currentHole) || Number(h.hole) === Number(currentHole)
  ) || { par: 4 };

  // Enfileira o score no syncService — fila persistente em localStorage. Se offline,
  // fica em PENDING e é reenviado ao voltar. `dedupKey` garante que múltiplos cliques
  // no mesmo (group, user, hole) substituam pendências em vez de empilhar duplicatas.
  const enqueueScore = (userId, hole, strokes) => {
    syncService.enqueue({
      endpoint: '/training/score',
      payload: {
        group_id:    Number(groupId),
        user_id:     Number(userId),
        hole_number: Number(hole),
        strokes:     Number(strokes),
      },
      dedupKey: `training:${groupId}:${userId}:${hole}`,
    });
  };

  // Persistência atômica: cada clique → debounce 400ms → enqueue offline-first.
  // `hole` vem EXPLÍCITO do onClick — é o buraco que o usuário viu na tela no
  // momento do toque, não o state React (que pode ter avançado). Se o state já
  // divergiu OU o busyRef está ativo, o clique é descartado com log.
  const handleScoreChange = (userId, delta, hole) => {
    if (!isCreator) return;
    if (busyRef.current) return;
    if (Number(hole) !== Number(currentHole)) {
      console.warn('[TrainingScorecard] Clique descartado — hole visual difere do state.', {
        holeClicked: hole, currentHole, userId, delta,
      });
      return;
    }
    const key = `${userId}-${hole}`;
    // Sempre começa no par (2026-12-02): sem marcação, a tela já mostra o par
    // e o − / + partem dele (par 4: − dá 3, + dá 5).
    const cur  = parseInt(scores[key]) || 0;
    const base = cur > 0 ? cur : (Number(currentHoleData.par) || 4);
    const next = base + delta;
    if (next < 1) return;

    lastLocalTouchAt.current[key] = Date.now();
    setScores(prev => ({ ...prev, [key]: next }));

    clearTimeout(saveTimers.current[key]);
    saveTimers.current[key] = setTimeout(() => {
      enqueueScore(userId, hole, next);
      delete saveTimers.current[key];
    }, 400);
  };

  // Drena timers pendentes de debounce imediatamente pro syncService (sync, não bloqueia).
  // Usado ao trocar de buraco ou navegar pra fora — garante que cliques ainda no debounce
  // virem enqueues antes de perder o timer. Depois disso a fila cuida da entrega.
  const flushPendingTimersForHole = (hole) => {
    players.forEach(p => {
      const key = `${p.id}-${hole}`;
      if (saveTimers.current[key]) {
        clearTimeout(saveTimers.current[key]);
        const s = scores[key];
        delete saveTimers.current[key];
        if (s > 0) enqueueScore(p.id, hole, s);
      }
    });
  };

  // Grava o par para quem ficou sem marcação nos buracos dados — é o número que
  // a tela mostrava. Só o marcador grava. Retorna quantos foram preenchidos.
  const fillParForHoles = (holes) => {
    if (!isCreator) return 0;
    const filled = {};
    holes.forEach(h => {
      const hd = holesData.find(x => Number(x.hole_number || x.hole) === Number(h));
      const par = Number(hd?.par) || (Number(h) === Number(currentHole) ? Number(currentHoleData.par) || 4 : 0);
      if (!par) return;
      players.forEach(p => {
        const key = `${p.id}-${h}`;
        if (!(Number(scores[key]) > 0)) {
          filled[key] = par;
          lastLocalTouchAt.current[key] = Date.now();
          enqueueScore(p.id, h, par);
        }
      });
    });
    const n = Object.keys(filled).length;
    if (n) setScores(prev => ({ ...prev, ...filled }));
    return n;
  };

  // Ao abrir a conferência, só completa com par os buracos que alguém já
  // marcou (os outros jogadores ficam com o par que estava na tela). Buraco em
  // que ninguém tocou fica vazio — finalizar com só 9 buracos não inventa o 10º.
  const openSummary = () => {
    const touched = [...new Set([...playedHoles, currentHole])].filter(h =>
      players.some(p => Number(scores[`${p.id}-${h}`]) > 0));
    fillParForHoles(touched);
    setShowSummary(true);
  };

  const flushAllPendingTimers = () => {
    Object.entries(saveTimers.current).forEach(([key, timerId]) => {
      clearTimeout(timerId);
      const [uid, hNum] = key.split('-');
      const s = scores[key];
      delete saveTimers.current[key];
      if (s > 0) enqueueScore(uid, hNum, s);
    });
  };

  // Avança ou recua o buraco. Como o syncService cuida da entrega offline-first,
  // não bloqueamos por espera de servidor — só drenamos timers de debounce pra
  // que cliques pendentes virem enqueues antes da transição.
  const changeHole = (delta) => {
    if (busyRef.current) return;
    busyRef.current = true;
    const holeBeforeChange = currentHole;
    try {
      if (delta > 0) {
        // Quem não foi mexido fica com o par (o número que estava na tela).
        flushPendingTimersForHole(holeBeforeChange);
        fillParForHoles([holeBeforeChange]);
        if (!isReviewMode && playedHoles.length >= 18) { openSummary(); return; }
        let next = holeBeforeChange + 1; if (next > 18) next = 1;
        if (!playedHoles.includes(next)) setPlayedHoles(prev => [...prev, next]);
        sessionStorage.setItem(sessionKey, next);
        setCurrentHole(next);
      } else if (delta < 0) {
        let prev = holeBeforeChange - 1; if (prev < 1) prev = 18;
        if (!playedHoles.includes(prev)) { alert('Você não pode voltar antes do tee de saída.'); return; }
        sessionStorage.setItem(sessionKey, prev);
        setCurrentHole(prev);
      }
    } finally {
      busyRef.current = false;
    }
  };

  // Modelo A1: toque na faixa de buracos. Só abre buracos já liberados
  // (playedHoles); avançar pra buraco novo continua pelo botão de baixo.
  const goToHole = (target) => {
    const n = Number(target);
    if (busyRef.current || n === Number(currentHole) || !playedHoles.includes(n)) return;
    busyRef.current = true;
    try {
      flushPendingTimersForHole(currentHole);
      sessionStorage.setItem(sessionKey, n);
      setCurrentHole(n);
    } finally {
      busyRef.current = false;
    }
  };

  const calculateTotal = (userId) => {
    let gross = 0, totalPar = 0;
    for (let h = 1; h <= 18; h++) {
      const s = scores[`${userId}-${h}`];
      if (s > 0) {
        gross += s;
        const hole = holesData.find(hd => (hd.hole_number || hd.hole) === h);
        if (hole) totalPar += hole.par;
      }
    }
    if (gross === 0) return { gross: 0, vsPar: 'E' };
    const diff = gross - totalPar;
    return { gross, vsPar: diff === 0 ? 'E' : diff > 0 ? `+${diff}` : `${diff}` };
  };

  // Bug B — 2026-08-13: validação de completude antes de finalizar.
  // Deriva expectedHoles de holesData.length (não hardcoded 18) — suporta
  // treino/torneio de 9 buracos quando existirem.
  const expectedHoles = holesData.length > 0 ? holesData.length : 18;
  const incompleteEntries = getIncompleteEntries(players, scores, expectedHoles);
  const hasAnyScore = Object.values(scores).some(v => Number(v) > 0);
  // "10, 11, 12, 13" → "10 a 13" (lista curta no aviso de percurso incompleto)
  const holeRanges = (list) => {
    const out = [];
    for (let i = 0; i < list.length; i++) {
      let j = i;
      while (j + 1 < list.length && list[j + 1] === list[j] + 1) j++;
      out.push(j > i ? `${list[i]} a ${list[j]}` : `${list[i]}`);
      i = j;
    }
    return out.join(', ');
  };

  const handleFinish = async () => {
    if (!isCreator || isFinishingRef.current) return;
    if (!navigator.onLine) { alert('Aguarde a conexão voltar para finalizar o treino.'); return; }

    // Treino rápido (2026-12-15): percurso incompleto é permitido — o aviso e a
    // confirmação ficam no modal de conferência. Só exige 1 buraco marcado.
    if (!hasAnyScore) {
      alert('Nenhum buraco foi marcado. Marque pelo menos um buraco ou cancele o treino.');
      return;
    }

    isFinishingRef.current = true;
    setIsFinishing(true);
    try {
      // Drena timers de debounce → enqueue. Depois força um flush e reverifica: se
      // ainda sobrou pendência (rede caiu no meio), aborta pra não finalizar sem
      // ter certeza que todos os scores chegaram ao servidor.
      flushAllPendingTimers();
      await syncService.flush();
      const finalStatus = syncService.getStatus();
      if (finalStatus.pending > 0 || finalStatus.syncing) {
        alert(`Ainda há ${finalStatus.pending || 1} tacada(s) sincronizando. Aguarde o indicador zerar antes de finalizar.`);
        return;
      }

      const loggedUser = getUser();
      try {
        await api.post('/training/finish', {
          group_id: Number(groupId),
          creator_id: loggedUser?.id,
          allow_incomplete: incompleteEntries.length > 0,
        });
      } catch (err) {
        // Backend detectou incompletude (defense-in-depth): mostra o que faltou
        const data = err.response?.data;
        if (err.response?.status === 400 && Array.isArray(data?.missing) && data.missing.length > 0) {
          alert(`Cartão incompleto (checado no servidor):\n\n${formatIncompleteSummary(data.missing)}`);
          return;
        }
        throw err;
      }

      // Limpa localStorage e sessionStorage APÓS o backend confirmar o encerramento
      localStorage.removeItem('activeTrainingGroup');
      localStorage.removeItem(`training_hole_${groupId}`);
      localStorage.removeItem(`training_snap_${groupId}`);
      sessionStorage.removeItem(sessionKey);
      setShowSummary(false);
      setGroupStatus('finalizado');
    } catch {
      alert('Falha ao encerrar o treino. Verifique a conexão e tente novamente.');
    } finally {
      isFinishingRef.current = false;
      setIsFinishing(false);
    }
  };

  // ── Estilos compartilhados ──
  const st = {
    page:       { padding: '15px', backgroundColor: theme.bg, minHeight: '100vh', color: theme.textMain, textAlign: 'center' },
    holeNav:    { display: 'flex', justifyContent: 'space-between', alignItems: 'center', backgroundColor: theme.card, padding: '15px', borderRadius: '10px', marginBottom: '20px', boxShadow: '0 4px 6px rgba(0,0,0,0.3)' },
    navBtn:     { backgroundColor: theme.cardLight, color: theme.textMain, border: 'none', padding: '10px 20px', borderRadius: '5px', fontSize: '20px', cursor: 'pointer' },
    playerCard: { backgroundColor: theme.card, padding: '15px', borderRadius: '10px', marginBottom: '15px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', border: `1px solid ${theme.cardLight}` },
    scoreBtn:   { width: '45px', height: '45px', borderRadius: '50%', border: 'none', fontSize: '24px', fontWeight: 'bold', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' },
    finishBtn:  { width: '100%', padding: '15px', backgroundColor: 'transparent', color: theme.textMain, fontSize: '17px', fontWeight: 'bold', border: `2px solid ${accent}`, borderRadius: '10px', cursor: 'pointer', marginTop: '30px', marginBottom: '20px' },
    btnBack:    { backgroundColor: 'transparent', color: theme.textMuted, border: 'none', padding: '8px 12px', minHeight: 44, borderRadius: '8px', fontWeight: 'bold', cursor: 'pointer', fontSize: '13px', display: 'inline-flex', alignItems: 'center', gap: '6px' },
  };

  if (!groupId) return null;

  if (isLoading) return (
    <div style={{ backgroundColor: theme.bg, minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ color: theme.textMuted, fontSize: '14px' }}>Carregando treino...</div>
    </div>
  );

  if (fetchError) return (
    <div style={{ backgroundColor: theme.bg, minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '16px', padding: '20px' }}>
      <div style={{ color: theme.textMuted, fontSize: '14px', textAlign: 'center' }}>Falha ao conectar com o servidor.</div>
      <button
        onClick={fetchData}
        style={{ backgroundColor: accent, color: '#000', border: 'none', padding: '12px 28px', borderRadius: '10px', fontWeight: 'bold', fontSize: '15px', cursor: 'pointer' }}
      >
        Tentar novamente
      </button>
      <button
        onClick={() => navigate('/daily-training')}
        style={{ backgroundColor: 'transparent', color: theme.textMuted, border: `1px solid ${theme.cardLight}`, padding: '10px 24px', borderRadius: '10px', fontWeight: 'bold', fontSize: '14px', cursor: 'pointer' }}
      >
        Voltar ao Treino
      </button>
    </div>
  );

  if (!group) return (
    <div style={{ backgroundColor: theme.bg, minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ color: theme.textMuted, fontSize: '14px' }}>Carregando treino...</div>
    </div>
  );

  // ══════════════════════════════════════════════════
  // FASE 1: SALA DE ESPERA
  // ══════════════════════════════════════════════════
  if (groupStatus === 'aguardando') {
    return (
      <div style={{ backgroundColor: theme.bg, minHeight: '100vh', color: theme.textMain }}>
        <div style={{ maxWidth: '480px', margin: '0 auto', padding: '20px 16px 32px', display: 'flex', flexDirection: 'column', gap: '18px', boxSizing: 'border-box' }}>

          <header style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <button
              onClick={() => navigate('/daily-training')}
              aria-label="Voltar"
              style={{ width: 44, height: 44, borderRadius: 22, border: 'none', backgroundColor: theme.card, color: theme.textMain, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
            >
              <LuArrowLeft size={20} />
            </button>
            <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0, textAlign: 'left' }}>
              <span style={{ fontSize: 18, fontWeight: 700 }}>Treino do dia</span>
              <span style={{ fontSize: 12, color: theme.textMuted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{group.group_name || 'Treino'}</span>
            </span>
          </header>

          {/* Quem está jogando */}
          <section aria-label="Quem está jogando" style={{ display: 'flex', flexDirection: 'column', gap: '8px', textAlign: 'left' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <h2 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Quem está jogando</h2>
              <span style={{ fontSize: 12, color: theme.textMuted }}>{players.length} de 4</span>
            </div>
            <div style={{ backgroundColor: theme.card, borderRadius: 16, overflow: 'hidden' }}>
              {players.map((p, i) => {
                // Parceiro adicionado pelo nome já entra valendo (2026-12-02);
                // o marcador pode tirá-lo antes de começar.
                const adicionado = !!p.added_by && p.id !== group.creator_id;
                return (
                  <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '12px 14px', minHeight: 60, boxSizing: 'border-box', borderTop: i ? `1px solid ${theme.cardLight}` : 'none' }}>
                    <span style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: p.id === group.creator_id ? accent : theme.cardLight, color: p.id === group.creator_id ? '#052e16' : theme.textMain, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700, flexShrink: 0 }}>
                      {(p.name || '').split(' ').filter(Boolean).slice(0, 2).map(x => x[0].toUpperCase()).join('')}
                    </span>
                    <span style={{ display: 'flex', flexDirection: 'column', gap: 2, flexGrow: 1, minWidth: 0 }}>
                      <span style={{ fontSize: 15, fontWeight: 600 }}>{p.name}</span>
                      <span style={{ fontSize: 12, color: theme.textMuted }}>
                        {p.id === group.creator_id ? 'Marcador' : adicionado ? 'Adicionado pelo nome' : 'Entrou pelo código'}
                      </span>
                    </span>
                    {adicionado && isCreator && (
                      <button
                        onClick={async () => {
                          try {
                            await api.post('/training/remove-player', { group_id: Number(groupId), user_id: p.id });
                            fetchDataRef.current?.();
                          } catch (e) {
                            alert(e.response?.data?.message || 'Não foi possível remover.');
                          }
                        }}
                        aria-label={`Remover ${p.name}`}
                        style={{ height: 36, padding: '0 10px', borderRadius: 8, border: `1px solid ${theme.cardLight}`, backgroundColor: 'transparent', color: theme.textMuted, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
                      >
                        Remover
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Adicionar parceiros do clube pelo nome (entram já valendo) */}
          <AddPartners
            groupId={groupId}
            players={players}
            onChange={() => fetchDataRef.current?.()}
            theme={{ ...theme, border: theme.cardLight }}
          />

          {/* Código / QR pra quem quiser entrar agora pelo próprio celular */}
          <section aria-label="Entrar pelo código" style={{ backgroundColor: theme.card, borderRadius: 16, padding: '14px 16px', display: 'flex', alignItems: 'center', gap: '14px', textAlign: 'left' }}>
            <span style={{ display: 'flex', flexDirection: 'column', gap: 2, flexGrow: 1 }}>
              <span style={{ fontSize: 13, color: theme.textMuted }}>Quem estiver com o celular entra pelo código</span>
              <span style={{ fontSize: 26, fontWeight: 800, letterSpacing: 4, color: theme.textMain }}>{group.access_code}</span>
            </span>
            <button
              onClick={() => navigator.clipboard?.writeText(group.access_code).catch(() => {})}
              style={{ height: 40, padding: '0 14px', borderRadius: 10, border: `1px solid ${theme.cardLight}`, backgroundColor: 'transparent', color: theme.textMain, cursor: 'pointer', fontWeight: 600, fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}
            >
              <LuCopy size={14} aria-hidden /> Copiar
            </button>
          </section>

          <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5, color: theme.textMuted, textAlign: 'left' }}>
            O marcador anota as tacadas de todos. Quem foi adicionado pelo nome já entra no ranking do dia, sem precisar confirmar.
          </p>

          {isCreator ? (
            <button
              onClick={openHandicapModal}
              style={{ width: '100%', height: 56, backgroundColor: accent, color: '#052e16', fontSize: 16, fontWeight: 700, border: 'none', borderRadius: 14, cursor: 'pointer' }}
            >
              Começar partida · {players.length} {players.length === 1 ? 'jogador' : 'jogadores'}
            </button>
          ) : (
            <div style={{ padding: '14px', backgroundColor: theme.card, borderRadius: 12, fontSize: 14, color: theme.textMuted }}>
              Aguardando o marcador começar a partida.
            </div>
          )}

          {isCreator ? (
            <button onClick={handleCancel} style={{ width: '100%', height: 44, backgroundColor: 'transparent', color: theme.dangerText, border: 'none', cursor: 'pointer', fontWeight: 600, fontSize: 14 }}>
              <LuTrash2 size={14} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
              Cancelar treino
            </button>
          ) : (
            <button onClick={handleLeave} style={{ width: '100%', height: 44, backgroundColor: 'transparent', color: theme.textMuted, border: 'none', cursor: 'pointer', fontWeight: 600, fontSize: 14 }}>
              <LuLogOut size={14} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
              Sair do grupo
            </button>
          )}
        </div>

        {/* Modal: handicaps antes de iniciar (criador) */}
        {showHcModal && (
          <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(2,6,23,0.93)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '20px' }}>
            <div style={{ backgroundColor: theme.card, borderRadius: '12px', padding: '28px 24px', width: '100%', maxWidth: '420px', border: `1px solid ${theme.cardLight}`, boxShadow: '0 20px 60px rgba(0,0,0,0.8)', maxHeight: '90vh', overflowY: 'auto' }}>
              <h2 style={{ color: accent, margin: 0, textAlign: 'center', fontSize: '20px', fontWeight: '800' }}>HANDICAPS</h2>
              <p style={{ color: theme.textMuted, fontSize: '14px', textAlign: 'center', margin: '8px 0 20px' }}>
                Insira o handicap de cada atleta para o <strong style={{ color: theme.textMain }}>Net Score</strong> e as categorias do ranking.
              </p>

              {players.map(p => (
                <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 0', borderBottom: `1px solid ${theme.cardLight}` }}>
                  <div style={{ textAlign: 'left', flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '15px', fontWeight: 'bold', color: theme.textMain }}>{p.name}</div>
                    <div style={{ fontSize: '12px', color: theme.textMuted }}>
                      {p.gender === 'M' || p.gender === 'Masculino' ? 'Masculino' : 'Feminino'}
                    </div>
                    <TeeSuggestionChip
                      handicap={hcValues[p.id]}
                      gender={p.gender}
                      rules={teeRules}
                    />
                  </div>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="54"
                    placeholder="0.0"
                    value={hcValues[p.id] ?? ''}
                    onChange={e => setHcValues(v => ({ ...v, [p.id]: e.target.value }))}
                    style={{ width: '90px', padding: '10px', borderRadius: '8px', border: `1px solid ${theme.cardLight}`, backgroundColor: theme.bg, color: accent, textAlign: 'center', fontSize: '18px', fontWeight: 'bold' }}
                  />
                </div>
              ))}

              <div style={{ display: 'flex', gap: '12px', marginTop: '24px' }}>
                <button
                  onClick={() => setShowHcModal(false)}
                  disabled={hcSaving}
                  style={{ flex: 1, padding: '14px', backgroundColor: 'transparent', color: theme.textMuted, border: `1px solid ${theme.cardLight}`, borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold' }}
                >
                  VOLTAR
                </button>
                <button
                  onClick={() => handleStartTraining()}
                  disabled={hcSaving}
                  style={{ flex: 2, padding: '14px', backgroundColor: hcSaving ? theme.cardLight : accent, color: hcSaving ? theme.textMuted : '#000', border: 'none', borderRadius: '8px', cursor: hcSaving ? 'wait' : 'pointer', fontWeight: '800' }}
                >
                  {hcSaving ? 'Iniciando...' : 'CONFIRMAR E INICIAR'}
                </button>
              </div>
            </div>
          </div>
        )}

        <style>{`@keyframes pulse { 0%,100%{opacity:1;} 50%{opacity:0.3;} }`}</style>
      </div>
    );
  }

  // ══════════════════════════════════════════════════
  // FASE 3: RESULTADO FINAL
  // ══════════════════════════════════════════════════
  if (groupStatus === 'finalizado') {
    const renderNine = (playerId, from, to) => (
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(9, 1fr)', gap: '3px', marginBottom: '8px' }}>
        {Array.from({ length: to - from + 1 }, (_, i) => from + i).map(num => {
          const hd = holesData.find(h => (h.hole_number || h.hole) === num) || { par: 4 };
          const s  = scores[`${playerId}-${num}`];
          const { bg, color, border } = holeBoxStyle(theme, s, hd.par);
          return (
            <div key={num} style={{ backgroundColor: bg, border: `1px solid ${border}`, borderRadius: '5px', padding: '4px 1px', textAlign: 'center' }}>
              <div style={{ fontSize: '8px',  color: theme.textMuted, fontWeight: 'bold' }}>B{num}</div>
              <div style={{ fontSize: '7px',  color: theme.textMuted }}>P{hd.par}</div>
              <div style={{ fontSize: '13px', fontWeight: '900', color }}>{s || '-'}</div>
            </div>
          );
        })}
      </div>
    );

    return (
      <div style={{ ...st.page, textAlign: 'left' }}>
        <div style={{ maxWidth: '480px', margin: '0 auto' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', paddingBottom: '12px', borderBottom: `1px solid ${theme.cardLight}` }}>
            <BackButton fallback="/daily-training" />
            <button
              onClick={() => navigate('/training-leaderboard', { state: { groupId } })}
              style={{ backgroundColor: theme.gold, color: '#000', border: 'none', padding: '0 16px', minHeight: 44, borderRadius: '10px', fontWeight: 'bold', cursor: 'pointer', fontSize: '14px' }}
            >
              <LuTrophy size={13} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
              Ranking
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '4px' }}>
            <span style={{ fontSize: '11px', color: accent, fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: '1.5px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <LuCircleCheck size={13} />
              TREINO FINALIZADO
            </span>
          </div>
          <h2 style={{ color: theme.textMain, margin: '0 0 20px', fontSize: '20px', fontWeight: '800' }}>{group.group_name}</h2>

          {players.map(p => {
            const { gross, vsPar } = calculateTotal(p.id);
            const isOpen   = expandedPlayer === p.id;
            const isNeg    = vsPar.toString().startsWith('-');
            const parColor = isNeg ? theme.successText : vsPar === 'E' ? theme.textMuted : theme.dangerText;

            return (
              <div key={p.id} style={{ backgroundColor: theme.card, borderRadius: '14px', marginBottom: '12px', border: `1px solid ${theme.cardLight}`, overflow: 'hidden' }}>
                <div
                  onClick={() => setExpandedPlayer(isOpen ? null : p.id)}
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 18px', cursor: 'pointer' }}
                >
                  <div>
                    <div style={{ fontWeight: 'bold', color: theme.textMain, fontSize: '15px' }}>{p.name}</div>
                    <div style={{ fontSize: '11px', color: theme.textMuted, marginTop: '2px' }}>{isOpen ? '▲' : '▼'}</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontWeight: '800', fontSize: '22px', color: theme.textMain }}>{gross || '—'}</div>
                    <div style={{ fontSize: '12px', fontWeight: 'bold', color: parColor }}>{vsPar}</div>
                  </div>
                </div>

                {isOpen && (
                  <div style={{ padding: '0 12px 14px', borderTop: `1px solid ${theme.cardLight}`, paddingTop: '12px' }}>
                    <div style={{ fontSize: '9px', color: theme.textMuted, fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '6px' }}>IDA — FRONT 9</div>
                    {renderNine(p.id, 1, 9)}
                    <div style={{ fontSize: '9px', color: theme.textMuted, fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '6px' }}>VOLTA — BACK 9</div>
                    {renderNine(p.id, 10, 18)}
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '10px', paddingTop: '8px', borderTop: `1px solid ${theme.cardLight}` }}>
                      {[
                        { color: theme.goldText, label: 'Eagle / HiO' },
                        { color: theme.successText, label: 'Birdie' },
                        { color: theme.textSub, label: 'Par' },
                        { color: theme.dangerText, label: 'Bogey+' },
                      ].map(({ color, label }) => (
                        <div key={label} style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <div style={{ width: '8px', height: '8px', borderRadius: '2px', backgroundColor: color, flexShrink: 0 }} />
                          <span style={{ fontSize: '9px', color: theme.textMuted }}>{label}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          <button
            onClick={() => navigate('/training-leaderboard', { state: { groupId } })}
            style={{ width: '100%', padding: '16px', backgroundColor: theme.gold, color: '#000', fontSize: '16px', fontWeight: '900', border: 'none', borderRadius: '8px', cursor: 'pointer', marginTop: '8px' }}
          >
            <LuTrophy size={15} style={{ verticalAlign: 'text-bottom', marginRight: 8 }} />
            Ver Ranking do Dia
          </button>
          <div style={{ height: '40px' }} />
        </div>
      </div>
    );
  }

  // ══════════════════════════════════════════════════
  // FASE 2: SCORECARD ATIVO + MODAL DE CONFERÊNCIA
  // ══════════════════════════════════════════════════
  // ── Modelo A1 (2026-12-02): mesmo visual da marcação do torneio.
  const totalHoles = holesData.length > 0 ? holesData.length : 18;
  const parOf = (n) => {
    const h = holesData.find(hd => Number(hd.hole_number || hd.hole) === Number(n));
    return h ? Number(h.par) : null;
  };
  const grossToPar = (userId) => {
    let diff = 0, any = false;
    for (let h = 1; h <= 18; h++) {
      const s = Number(scores[`${userId}-${h}`]);
      const par = parOf(h);
      if (s > 0 && par) { diff += s - par; any = true; }
    }
    return any ? diff : null;
  };
  const isHoleDone = (n) => players.length > 0 && players.every(p => Number(scores[`${p.id}-${n}`]) > 0);
  const prevHole = currentHole - 1 < 1 ? 18 : currentHole - 1;
  const nextHole = currentHole + 1 > 18 ? 1 : currentHole + 1;
  // FASE 2 só com o treino em andamento. Qualquer outro estado (ex.: cancelado
  // enquanto a tela recarrega) nunca mostra o scorecard editável.
  if (groupStatus !== 'ativo') return (
    <div style={{ backgroundColor: theme.bg, minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ color: theme.textMuted, fontSize: '14px' }}>Carregando treino...</div>
    </div>
  );

  const isFinalStep = !isReviewMode && playedHoles.length >= 18;

  return (
    <div style={{ backgroundColor: theme.bg, minHeight: '100dvh', color: theme.textMain, textAlign: 'center' }}>
      {offlineMode && (
        <div role="status" style={{ padding: '8px 16px', backgroundColor: 'rgba(234,179,8,0.12)', borderBottom: `1px solid ${theme.gold}55`, color: theme.textMain, fontSize: 13, lineHeight: 1.4 }}>
          Sem sinal: marcando no aparelho. As tacadas são enviadas quando a conexão voltar.
        </div>
      )}
      {/* Modal de Conferência */}
      {showSummary && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(2,6,23,0.93)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '20px' }}>
          <div style={{ backgroundColor: theme.card, borderRadius: '20px', padding: '28px 24px', width: '100%', maxWidth: '420px', border: `1px solid ${theme.cardLight}`, boxShadow: '0 20px 60px rgba(0,0,0,0.8)', maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ fontSize: '10px', color: theme.textMuted, textTransform: 'uppercase', letterSpacing: '2px', textAlign: 'center', marginBottom: '4px' }}>CONFERÊNCIA DE PONTOS</div>
            <h2 style={{ color: theme.gold, textAlign: 'center', margin: '0 0 24px', fontSize: '20px' }}>Resumo do Treino</h2>

            {players.map(p => {
              const { gross, vsPar } = calculateTotal(p.id);
              const isNeg    = vsPar.toString().startsWith('-');
              const parColor = isNeg ? theme.successText : vsPar === 'E' ? theme.textMuted : theme.dangerText;
              return (
                <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: `1px solid ${theme.cardLight}`, padding: '14px 0' }}>
                  <div style={{ fontWeight: 'bold', color: theme.textMain, fontSize: '15px' }}>{p.name}</div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontWeight: 'bold', fontSize: '22px', color: theme.textMain }}>{gross || '—'}</div>
                    <div style={{ fontSize: '11px', color: theme.textMuted }}>tacadas</div>
                    <div style={{ fontSize: '13px', fontWeight: 'bold', color: parColor }}>{vsPar}</div>
                  </div>
                </div>
              );
            })}

            {isCreator && (() => {
              const hasPending = syncStatus.pending > 0 || syncStatus.syncing;
              const hasIncomplete = incompleteEntries.length > 0;
              const blocked = isFinishing || hasPending || !hasAnyScore;
              return (
                <>
                  {hasIncomplete && (
                    <div role="alert" style={{ marginTop: '18px', padding: '14px', backgroundColor: 'rgba(234,179,8,0.10)', border: `1px solid ${theme.gold}66`, borderRadius: '10px', fontSize: '13px', color: theme.textMain, textAlign: 'left', lineHeight: 1.5 }}>
                      <div style={{ fontWeight: 700, marginBottom: '4px', color: theme.gold, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <LuTriangleAlert size={16} aria-hidden /> Percurso não completado
                      </div>
                      <div style={{ color: theme.textSub }}>
                        Nem todos os buracos foram jogados. Deseja mesmo finalizar o treino? Ele entra no ranking com os buracos marcados.
                      </div>
                      {incompleteEntries.map(m => (
                        <div key={m.user_id} style={{ marginTop: '6px', fontSize: '12px', color: theme.textMuted }}>
                          <strong style={{ color: theme.textSub }}>{m.name}:</strong> sem {m.missing_holes.length === 1 ? 'o buraco' : 'os buracos'} {holeRanges(m.missing_holes)}
                        </div>
                      ))}
                    </div>
                  )}
                  {hasPending && (
                    <div style={{ marginTop: '18px', padding: '10px 12px', backgroundColor: 'rgba(234,179,8,0.10)', border: `1px solid ${theme.gold}55`, borderRadius: '8px', fontSize: '12px', color: theme.gold, textAlign: 'center' }}>
                      {syncStatus.online
                        ? `Sincronizando ${syncStatus.pending} tacada(s) — aguarde o indicador zerar.`
                        : `${syncStatus.pending} tacada(s) sem envio — aguarde a conexão voltar.`}
                    {syncStatus.online && !syncStatus.syncing && (
                      <button type="button" onClick={() => syncService.flush()}
                        style={{ display: 'block', margin: '8px auto 0', minHeight: 36, padding: '0 14px', borderRadius: 8, border: `1px solid ${theme.gold}88`, backgroundColor: 'transparent', color: theme.gold, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
                        Enviar agora
                      </button>
                    )}
                    </div>
                  )}
                  <button
                    disabled={blocked}
                    style={{ width: '100%', padding: '16px', backgroundColor: blocked ? theme.cardLight : accent, color: blocked ? theme.textMuted : '#000', fontSize: '16px', fontWeight: '900', border: 'none', borderRadius: '8px', cursor: blocked ? 'not-allowed' : 'pointer', marginTop: '12px', transition: 'all 0.2s' }}
                    onClick={handleFinish}
                  >
                    {isFinishing ? 'Finalizando...' : (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        <LuCheck size={16} />
                        {hasIncomplete ? 'Finalizar mesmo assim' : 'Confirmar e Encerrar Partida'}
                      </span>
                    )}
                  </button>
                </>
              );
            })()}
            <button
              style={{ width: '100%', padding: '14px', backgroundColor: 'transparent', color: theme.textMuted, border: `1px solid ${theme.cardLight}`, fontSize: '14px', fontWeight: 'bold', borderRadius: '10px', cursor: 'pointer', marginTop: '10px' }}
              onClick={() => { setShowSummary(false); setIsReviewMode(true); }}
            >
              <LuPencil size={13} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
              Voltar e Editar
            </button>
          </div>
        </div>
      )}

      <div style={{ maxWidth: 480, margin: '0 auto', minHeight: '100dvh', display: 'flex', flexDirection: 'column' }}>
        <ScorecardHeader
          title="Treino do dia"
          subtitle={group.group_name || 'Treino'}
          syncStatus={isCreator ? syncStatus : null}
          note={!isCreator ? (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' }}>
              <LuEye size={12} aria-hidden />
              Só o marcador anota
            </span>
          ) : null}
          onBack={() => { flushAllPendingTimers(); navigate('/daily-training'); }}
          onRanking={() => { flushAllPendingTimers(); navigate('/training-leaderboard', { state: { returnHole: currentHole, groupId } }); }}
        />

        <HoleStrip
          total={totalHoles}
          current={currentHole}
          isDone={isHoleDone}
          canOpen={(n) => playedHoles.includes(n)}
          onSelect={goToHole}
        />

        <HoleHero hole={currentHoleData} holeNumber={currentHole} totalHoles={totalHoles} slotMap={slotMap} />

        {/* Atletas */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8, padding: '0 12px 16px' }}>
          {players.map(p => (
            <PlayerScoreRow
              key={p.id}
              id={p.id}
              name={p.name}
              detail={askHandicap && p.handicap !== null && p.handicap !== undefined && p.handicap !== '' ? <span>HCP {p.handicap}</span> : null}
              toPar={grossToPar(p.id)}
              totalText="no total"
              strokes={scores[`${p.id}-${currentHole}`] || (isCreator ? (currentHoleData.par || 4) : undefined)}
              par={currentHoleData.par || 4}
              readOnly={!isCreator}
              onMinus={() => handleScoreChange(p.id, -1, currentHole)}
              onPlus={() => handleScoreChange(p.id, 1, currentHole)}
            />
          ))}

          {isCreator && (
            <>
              <button
                type="button"
                onClick={openSummary}
                style={{
                  width: '100%', height: 52, marginTop: 8, borderRadius: 14, cursor: 'pointer',
                  backgroundColor: 'transparent', color: theme.textMain, fontSize: 15, fontWeight: 800,
                  border: `1.5px solid ${accent}`, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                }}
              >
                <LuClipboardList size={18} aria-hidden />
                Finalizar treino
              </button>
              {/* Escape hatch pro criador que percebeu no meio do jogo que o treino
                  foi criado errado. Descarta tudo; não invalida ranking finalizado. */}
              <button
                type="button"
                onClick={handleCancel}
                style={{
                  width: '100%', height: 44, backgroundColor: 'transparent', color: theme.dangerText,
                  border: 'none', cursor: 'pointer', fontWeight: 600, fontSize: 14,
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                }}
              >
                <LuTrash2 size={14} aria-hidden />
                Excluir treino
              </button>
            </>
          )}
        </div>

        <HoleNavBar
          prevHole={prevHole}
          prevDisabled={!playedHoles.includes(prevHole)}
          onPrev={() => changeHole(-1)}
          nextLabel={isFinalStep ? 'Conferir cartão' : `Buraco ${nextHole}`}
          isFinal={isFinalStep}
          onNext={() => changeHole(1)}
        />
      </div>
    </div>
  );
}

export default TrainingScorecard;
