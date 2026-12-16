// frontend/src/components/UpdatePrompt.js
// Aviso "Nova versão disponível" (2026-12-15). O service worker baixa a versão
// nova em segundo plano; aqui o usuário decide a hora de trocar — nunca no meio
// de uma digitação. Toque em "Atualizar" → SW novo assume → index.js recarrega.
import React, { useEffect, useState } from 'react';
import { LuRefreshCw } from 'react-icons/lu';

export default function UpdatePrompt() {
  const [registration, setRegistration] = useState(null);
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    const onUpdate = (e) => setRegistration(e.detail);
    window.addEventListener('birdify:update-available', onUpdate);
    return () => window.removeEventListener('birdify:update-available', onUpdate);
  }, []);

  if (!registration) return null;

  const update = () => {
    setUpdating(true);
    if (registration.waiting) registration.waiting.postMessage({ type: 'SKIP_WAITING' });
    else window.location.reload();
    // Rede de segurança: se o SW não assumir em 4 s, recarrega mesmo assim.
    setTimeout(() => window.location.reload(), 4000);
  };

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        position: 'fixed', left: 16, right: 16, bottom: 'calc(88px + env(safe-area-inset-bottom, 0px))',
        zIndex: 10000, maxWidth: 480, margin: '0 auto',
        display: 'flex', alignItems: 'center', gap: 12, padding: '12px 12px 12px 16px',
        backgroundColor: '#1e293b', color: '#f8fafc', border: '1px solid #334155', borderRadius: 14,
        boxShadow: '0 12px 32px rgba(0,0,0,0.45)', fontFamily: 'inherit',
      }}
    >
      <span style={{ flex: 1, fontSize: 14, lineHeight: 1.4 }}>
        <strong style={{ display: 'block', fontWeight: 600 }}>Nova versão disponível</strong>
        <span style={{ color: '#cbd5e1', fontSize: 13 }}>Atualize para usar a versão mais recente.</span>
      </span>
      <button
        type="button"
        onClick={update}
        disabled={updating}
        style={{
          flex: 'none', minHeight: 44, padding: '0 16px', borderRadius: 10, border: 'none',
          backgroundColor: '#22c55e', color: '#052e16', fontWeight: 700, fontSize: 14,
          cursor: updating ? 'default' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6,
        }}
      >
        <LuRefreshCw size={16} aria-hidden style={updating ? { animation: 'bf-upd-spin 0.9s linear infinite' } : undefined} />
        {updating ? 'Atualizando' : 'Atualizar'}
        <style>{'@keyframes bf-upd-spin { to { transform: rotate(360deg) } }'}</style>
      </button>
    </div>
  );
}
