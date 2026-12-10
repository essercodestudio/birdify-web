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

api.interceptors.response.use(
  response => response,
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
    if (error.response && error.response.status === 401 && !isAuthCall) {
      clearSession();
      window.location.href = '/login';
    }
    return Promise.reject(error);
  }
);

export default api;
