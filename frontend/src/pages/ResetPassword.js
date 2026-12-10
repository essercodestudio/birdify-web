import React, { useState } from 'react';
import { useBirdifyTheme } from "../hooks/useBirdifyTheme";
import api from '../services/api';
import { useParams, useNavigate } from 'react-router-dom';

function ResetPassword() {
  const { token } = useParams(); // Pega o token da URL
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const birdTheme = useBirdifyTheme();

  const theme = { ...birdTheme, bg: birdTheme.bg, card: birdTheme.card, accent: birdTheme.mode === "light" ? "#15803d" : "#22c55e", text: birdTheme.textMain, textMuted: birdTheme.textMuted };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      setMessage('As senhas não coincidem!');
      return;
    }

    setLoading(true);
    setMessage('');
    try {
      const res = await api.post('/auth/reset-password', { token, newPassword });
      setMessage(`${res.data.message} Por segurança, saímos da sua conta em todos os aparelhos.`);
      setTimeout(() => navigate('/login'), 3500); // Manda pro login depois de 3 segundos
    } catch (error) {
      setMessage(error.response?.data?.message || 'Erro ao redefinir a senha. O link pode ter expirado.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ backgroundColor: theme.bg, minHeight: '100vh', display: 'flex', justifyContent: 'center', alignItems: 'center', color: theme.text }}>
      <div style={{ backgroundColor: theme.card, padding: '30px', borderRadius: '12px', width: '100%', maxWidth: '400px', textAlign: 'center', boxShadow: '0 10px 25px rgba(0,0,0,0.5)' }}>
        <h2 style={{ color: theme.accent, marginBottom: '20px' }}>Criar Nova Senha</h2>
        
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
          <input 
            type="password" placeholder="Nova senha (mínimo 8 caracteres)" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required minLength={8} maxLength={72} autoComplete="new-password" aria-label="Nova senha"
            style={{ padding: '12px', borderRadius: '8px', border: 'none', backgroundColor: theme.cardLight, color: theme.textMain }}
          />
          <input 
            type="password" placeholder="Confirmar nova senha" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required minLength={8} maxLength={72} autoComplete="new-password" aria-label="Confirmar nova senha"
            style={{ padding: '12px', borderRadius: '8px', border: 'none', backgroundColor: theme.cardLight, color: theme.textMain }}
          />
          <button type="submit" disabled={loading} style={{ padding: '12px', borderRadius: '8px', border: 'none', backgroundColor: theme.accent, color: '#000', fontWeight: 'bold', cursor: loading ? 'not-allowed' : 'pointer' }}>
            {loading ? 'Salvando...' : 'Salvar Nova Senha'}
          </button>
        </form>

        {message && <p style={{ marginTop: '15px', fontSize: '14px', color: theme.text }}>{message}</p>}
      </div>
    </div>
  );
}

export default ResetPassword;