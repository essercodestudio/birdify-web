import axios from 'axios';
import { getToken, clearSession } from './authStorage';

const isProduction = process.env.NODE_ENV === 'production';

// REACT_APP_API_URL prevalece em qualquer ambiente. Em produção, o fallback
// é o path relativo /api (mesma origem). Em dev, o backend local.
const baseURL = process.env.REACT_APP_API_URL
  || (isProduction ? '/api' : 'http://localhost:3001/api');

const api = axios.create({
  baseURL,
  timeout: 10000,
});

api.interceptors.request.use(config => {
  if (config.method === 'get') {
    config.params = { ...config.params, _t: Date.now() };
    config.headers = {
      ...config.headers,
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      'Pragma': 'no-cache',
      'Expires': '0',
    };
  }

  const token = getToken();
  if (token) {
    config.headers = { ...config.headers, Authorization: `Bearer ${token}` };
  }

  return config;
});

// Mensagem em português, pronta para mostrar ao jogador (2026-12-15).
// Telas usam `err.friendlyMessage` e nunca o texto técnico do axios
// ("Network Error", "Request failed with status code 500"...).
export function friendlyMessage(error, fallback) {
  if (!error) return fallback || 'Algo deu errado. Tente de novo.';
  if (error.friendlyMessage) return error.friendlyMessage;
  const status = error.response?.status;
  const data = error.response?.data;
  if (error.code === 'ECONNABORTED' || /timeout/i.test(error.message || '')) {
    return 'O servidor demorou para responder. Tente de novo.';
  }
  if (!error.response) return 'Sem conexão. Tente de novo quando o sinal voltar.';
  if (status >= 500) return 'O Birdify está instável agora. Tente de novo em instantes.';
  const fromServer = data && typeof data === 'object' ? (data.message || data.error) : null;
  return fromServer || fallback || 'Não foi possível concluir. Tente de novo.';
}

// Resposta da API que não é JSON (ex.: página de login do Wi-Fi do clube,
// erro HTML do proxy) não pode chegar nas telas como se fosse dado — era a
// causa da tela branca ("x.map is not a function").
const isJsonResponse = (response) => {
  const rt = response.config?.responseType;
  if (rt === 'blob' || rt === 'arraybuffer') return true;
  if (response.status === 204) return true;
  const ct = String(response.headers?.['content-type'] || '');
  return ct.includes('application/json');
};

let redirectingToLogin = false;

api.interceptors.response.use(
  response => {
    if (!isJsonResponse(response)) {
      const err = new Error('Resposta inválida do servidor');
      err.config = response.config;
      err.friendlyMessage = 'Sem conexão com o Birdify. Confira a internet (Wi-Fi do clube pode pedir login).';
      return Promise.reject(err);
    }
    return response;
  },
  error => {
    // Clube bloqueado pelo Super Admin no meio do uso: avisa o App, que troca
    // a tela inteira pela mensagem de bloqueio.
    if (error.response && error.response.status === 423 && error.response.data?.code === 'CLUB_BLOCKED') {
      window.dispatchEvent(new CustomEvent('birdify:club-blocked', { detail: error.response.data.message }));
    }
    // 401 em /auth/* é login ou código errado — a própria tela mostra a
    // mensagem; não pode recarregar a página. Fora disso, 401 = sessão
    // expirada ou encerrada (troca de senha, "sair de todos os aparelhos").
    const isAuthCall = /\/auth\/(login|register|forgot-password|reset-password)/.test(error.config?.url || '');
    // Já na tela de login (ou redirecionando): não recarrega de novo — antes,
    // uma tacada pendente na fila gerava um loop infinito de recargas.
    if (error.response && error.response.status === 401 && !isAuthCall) {
      clearSession();
      if (!redirectingToLogin && window.location.pathname !== '/login') {
        redirectingToLogin = true;
        window.location.href = '/login?sessao=expirada';
      }
    }
    if (error && !error.friendlyMessage) {
      try { error.friendlyMessage = friendlyMessage(error); } catch (_) { /* sem mensagem */ }
    }
    return Promise.reject(error);
  }
);

export default api;
