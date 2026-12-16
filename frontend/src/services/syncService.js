// frontend/src/services/syncService.js
// Fila offline-first para envio de tacadas. Persiste em localStorage,
// reenvia ao detectar 'online' e expõe um pub/sub para a UI mostrar
// um indicador "Aguardando Conexão".

import api from './api';
import { getUser, getToken } from './authStorage';

const QUEUE_KEY = 'birdify_sync_queue';
const STATUS = {
  PENDING: 'pendente',
  SYNCING: 'sincronizando',
  SYNCED: 'sincronizado',
  FAILED: 'falhou',
  // Recusa definitiva do servidor (2026-12-15): ex. 409 treino já encerrado,
  // 403 sem permissão. Não conta como pendente, não bloqueia finalizar e não
  // é reenviado — antes ficava "Sincronizando" para sempre e travava a
  // finalização de qualquer partida seguinte no mesmo aparelho.
  REJECTED: 'recusado',
};

// 4xx que não adianta repetir. 401 (sessão expirou), 408 e 429 continuam
// pendentes: o envio volta a valer depois do login / da espera.
const isDefinitiveRejection = (status) =>
  status >= 400 && status < 500 && ![401, 408, 429].includes(status);

// Fila é do aparelho, mas cada item pertence a quem marcou. Outro usuário
// logado no mesmo aparelho não herda nem reenvia tacadas alheias.
const currentUserId = () => {
  try { return getUser()?.id ?? null; } catch { return null; }
};
const isMine = (item) => item.userId == null || currentUserId() == null || Number(item.userId) === Number(currentUserId());
const isOpen = (item) => item.status === STATUS.PENDING || item.status === STATUS.SYNCING || item.status === STATUS.FAILED;

const listeners = new Set(); // { cb, filter }
let flushing = false;

const safeParse = (raw, fallback) => {
  try { return raw ? JSON.parse(raw) : fallback; } catch { return fallback; }
};

const readQueue = () => safeParse(localStorage.getItem(QUEUE_KEY), []);

const writeQueue = (queue) => {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  } catch (e) {
    // Armazenamento cheio: tenta liberar espaço com o que já foi enviado.
    try {
      localStorage.setItem(QUEUE_KEY, JSON.stringify(queue.filter((i) => i.status !== STATUS.SYNCED && i.status !== STATUS.REJECTED)));
    } catch (_) { console.error('syncService: não foi possível gravar a fila', e); }
  }
  notify();
};

// Nova tentativa automática (2026-12-15): sinal ruim (timeout) ou erro 5xx
// deixavam a tacada "sincronizando" até o jogador mexer em algo. Agora tenta
// de novo em 5 s, 15 s, 30 s, 60 s... enquanto houver pendência.
const RETRY_DELAYS = [5000, 15000, 30000, 60000];
let retryTimer = null;
let retryAttempt = 0;
const scheduleRetry = () => {
  if (retryTimer) return;
  const hasOpen = readQueue().some((i) => isMine(i) && (i.status === STATUS.PENDING || i.status === STATUS.FAILED));
  if (!hasOpen) { retryAttempt = 0; return; }
  const delay = RETRY_DELAYS[Math.min(retryAttempt, RETRY_DELAYS.length - 1)];
  retryAttempt += 1;
  retryTimer = setTimeout(() => { retryTimer = null; flush(); }, delay);
};

const notify = () => {
  listeners.forEach((l) => {
    try { l.cb(getStatus(l.filter)); } catch (e) { console.error('syncService listener error', e); }
  });
};

const isOnline = () => (typeof navigator === 'undefined' ? true : navigator.onLine);

// `filter` opcional limita a contagem a uma partida (ex.: só os itens deste
// treino). Sem filtro: tudo do usuário atual.
export const getStatus = (filter) => {
  const mine = readQueue().filter((i) => isMine(i) && (!filter || filter(i)));
  return {
    online: isOnline(),
    pending: mine.filter((i) => i.status === STATUS.PENDING || i.status === STATUS.FAILED).length,
    syncing: mine.some((i) => i.status === STATUS.SYNCING),
  };
};

export const subscribe = (cb, filter) => {
  const l = { cb, filter };
  listeners.add(l);
  cb(getStatus(filter));
  return () => listeners.delete(l);
};

// Retorna todos os itens ainda não confirmados pelo servidor (PENDING, SYNCING, FAILED),
// opcionalmente filtrados. Usado pelas telas de scorecard pra reconstruir um "overlay"
// dos scores locais em cima do que veio do servidor no fetchData — evita que um refresh
// ou refetch (ex: socket dispara reload) apague tacadas marcadas offline.
export const getPendingItems = (filter) => {
  const pending = readQueue().filter((i) => isOpen(i) && isMine(i));
  return filter ? pending.filter(filter) : pending;
};

// Enfileira um envio. `dedupKey` (ex: "score:tournament:user:hole") garante que
// múltiplos cliques no mesmo input substituam a última versão pendente em vez
// de empilhar duplicatas.
export const enqueue = ({ endpoint, payload, dedupKey }) => {
  const queue = readQueue();
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  let nextQueue = queue;
  if (dedupKey) {
    nextQueue = queue.filter(
      (i) => !(i.dedupKey === dedupKey && (i.status === STATUS.PENDING || i.status === STATUS.FAILED))
    );
  }

  nextQueue.push({
    id,
    endpoint,
    payload,
    dedupKey: dedupKey || null,
    userId: currentUserId(),
    status: STATUS.PENDING,
    retries: 0,
    createdAt: Date.now(),
  });

  writeQueue(nextQueue);
  flush();
  return id;
};

// Processa todos os pendentes na ordem. Se um falhar por rede, marca como
// pendente novamente e interrompe o flush para tentar de novo no próximo online.
export const flush = async () => {
  if (flushing) return;
  if (!isOnline()) return;
  // Sem sessão não envia: o 401 levaria ao login em loop. A fila espera o
  // jogador entrar de novo (Login chama flush depois de entrar).
  if (!getToken()) return;
  if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }

  flushing = true;
  notify();

  try {
    let queue = readQueue();
    let dirty = false;

    for (let i = 0; i < queue.length; i++) {
      const item = queue[i];
      if (item.status === STATUS.SYNCED || item.status === STATUS.REJECTED) continue;
      if (!isMine(item)) continue; // fica guardado até o dono entrar de novo

      queue[i] = { ...item, status: STATUS.SYNCING };
      writeQueue(queue);

      try {
        const res = await api.post(item.endpoint, item.payload);
        // Guarda-corpo defensivo: se o backend retornar hole_number/user_id, precisa bater
        // com o que enviamos. Se divergir, algo muito errado aconteceu (proxy inverso
        // reordenando, backend com bug, MITM...) — logar em erro e não silenciar.
        // Não altera o fluxo (o servidor gravou o que enviamos), mas deixa rastro
        // para diagnosticar dessincronia como a do torneio real de 2026-08.
        const p = item.payload || {};
        const r = res?.data || {};
        if (p.hole_number != null && r.hole != null && Number(r.hole) !== Number(p.hole_number)) {
          console.error("[syncService] Resposta com hole divergente do payload!", {
            endpoint: item.endpoint, sent: p.hole_number, received: r.hole,
            user_id: p.user_id, tournament_id: p.tournament_id,
          });
        }
        if (p.user_id != null && r.user_id != null && Number(r.user_id) !== Number(p.user_id)) {
          console.error("[syncService] Resposta com user_id divergente do payload!", {
            endpoint: item.endpoint, sent: p.user_id, received: r.user_id,
          });
        }
        queue = readQueue();
        const idx = queue.findIndex((q) => q.id === item.id);
        if (idx !== -1) {
          queue[idx] = { ...queue[idx], status: STATUS.SYNCED, syncedAt: Date.now() };
          dirty = true;
          retryAttempt = 0;
        }
      } catch (err) {
        queue = readQueue();
        const idx = queue.findIndex((q) => q.id === item.id);
        if (idx !== -1) {
          const isNetworkError = !err.response;
          const code = err.response?.status;
          const rejected = !isNetworkError && isDefinitiveRejection(code);
          queue[idx] = {
            ...queue[idx],
            status: isNetworkError || code === 401 || code === 408 || code === 429
              ? STATUS.PENDING
              : rejected ? STATUS.REJECTED : STATUS.FAILED,
            rejectedAt: rejected ? Date.now() : undefined,
            retries: (queue[idx].retries || 0) + 1,
            lastError: err.response?.data?.message || err.message,
          };
          writeQueue(queue);
          // A tela da partida escuta e recarrega (ex.: treino cancelado ou
          // torneio encerrado enquanto o aparelho estava sem socket).
          if (rejected && typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('birdify:sync-rejected', { detail: queue[idx] }));
          }
        }
        if (!isOnline() || !err.response || err.response.status === 401) break;
      }
    }

    if (dirty) writeQueue(queue);
    pruneSynced();
  } finally {
    flushing = false;
    notify();
    scheduleRetry();
  }
};

// Remove itens já sincronizados há mais de 30s (mantém histórico curto
// para debug; sem isso a fila cresceria indefinidamente).
const pruneSynced = () => {
  const cutoff = Date.now() - 30_000;
  const rejectedCutoff = Date.now() - 24 * 60 * 60 * 1000; // recusados: guarda 1 dia para diagnóstico
  const queue = readQueue();
  const next = queue.filter((i) =>
    !(i.status === STATUS.SYNCED && i.syncedAt && i.syncedAt < cutoff) &&
    !(i.status === STATUS.REJECTED && (!i.rejectedAt || i.rejectedAt < rejectedCutoff)));
  if (next.length !== queue.length) writeQueue(next);
};

// Gerenciador global de reconexão. Anexa listener uma única vez por sessão.
let bootstrapped = false;
export const bootstrap = () => {
  if (bootstrapped || typeof window === 'undefined') return;
  bootstrapped = true;

  window.addEventListener('online', () => { retryAttempt = 0; flush(); });
  window.addEventListener('offline', () => { notify(); });
  // Voltou para o app (tela desbloqueada): tenta enviar o que ficou.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') flush();
  });
  // Tenta drenar ao iniciar — útil quando o app abre após F5 com pendências
  if (isOnline()) flush();
};

export const STATUS_LABELS = STATUS;

export default {
  enqueue,
  flush,
  subscribe,
  getStatus,
  getPendingItems,
  bootstrap,
};
