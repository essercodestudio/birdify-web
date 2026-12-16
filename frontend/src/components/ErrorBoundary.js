// frontend/src/components/ErrorBoundary.js
// Rede de segurança (2026-12-15): qualquer erro de tela vira uma mensagem com
// saída, nunca a tela branca. Arquivo de versão antiga que sumiu depois de um
// deploy (ChunkLoadError) recarrega sozinho uma única vez.
import React from 'react';

const RELOAD_FLAG = 'birdify_chunk_reload';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    const isChunk = /ChunkLoadError|Loading chunk|Unexpected token '<'/i.test(String(error?.name) + ' ' + String(error?.message));
    try {
      if (isChunk && !sessionStorage.getItem(RELOAD_FLAG)) {
        sessionStorage.setItem(RELOAD_FLAG, '1');
        window.location.reload();
        return;
      }
    } catch (_) { /* sem sessionStorage: segue para a tela de erro */ }
    console.error('Erro de tela:', error, info?.componentStack);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    const btn = {
      minHeight: 48, padding: '0 22px', borderRadius: 12, fontWeight: 700, fontSize: 15, cursor: 'pointer', fontFamily: 'inherit',
    };
    return (
      <div role="alert" style={{ minHeight: '100vh', backgroundColor: '#0f172a', color: '#f8fafc', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24, textAlign: 'center' }}>
        <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>Algo deu errado</h1>
        <p style={{ margin: 0, color: '#cbd5e1', fontSize: 15, lineHeight: 1.5, maxWidth: 340 }}>
          Esta tela não carregou. Suas tacadas já marcadas continuam guardadas.
        </p>
        <button type="button" onClick={() => window.location.reload()}
          style={{ ...btn, border: 'none', backgroundColor: '#22c55e', color: '#052e16' }}>
          Tentar de novo
        </button>
        <button type="button" onClick={() => { window.location.href = '/'; }}
          style={{ ...btn, minHeight: 44, border: '1px solid #334155', backgroundColor: 'transparent', color: '#f8fafc', fontWeight: 600, fontSize: 14 }}>
          Ir para o início
        </button>
      </div>
    );
  }
}
