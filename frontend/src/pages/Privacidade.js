import React from 'react';
import BackButton from '../components/BackButton';
import { useBirdifyTheme } from '../hooks/useBirdifyTheme';

const Privacidade = () => {
  const theme = useBirdifyTheme();
  return (
    <div style={{ backgroundColor: theme.bg, minHeight: '100vh', color: theme.textSub }}>
    <div style={{
      padding: '20px 20px 48px',
      maxWidth: '760px',
      margin: '0 auto',
      lineHeight: '1.7',
      fontSize: '15px',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
        <BackButton fallback="/" />
      </div>
      <h1 style={{ color: theme.textMain, fontSize: 26, fontWeight: 700, letterSpacing: -0.4 }}>Política de Privacidade</h1>
      <p>A sua privacidade é fundamental para nós. Esta política explica como os seus dados são tratados no nosso sistema de gestão de golfe.</p>
      
      <h3>1. Dados Recolhidos</h3>
      <p>Atualmente, recolhemos o seu <strong>nome completo</strong> e <strong>e-mail</strong> para identificação e gestão de scores. Futuramente, para melhorar a experiência e comunicação, poderemos solicitar o seu <strong>número de telefone</strong> e <strong>data de nascimento</strong> (para fins de categorias etárias e celebrações).</p>

      <h3>2. Utilização dos Dados</h3>
      <p>Os seus dados são utilizados exclusivamente para:
        <ul>
          <li>Gestão da sua participação em torneios e grupos.</li>
          <li>Cálculo de rankings e manutenção do histórico de scores.</li>
          <li>Comunicações essenciais sobre as partidas em que está inscrito.</li>
        </ul>
      </p>

      <h3>3. Segurança e Armazenamento</h3>
      <p>Os seus dados são armazenados num servidor privado (VPS) com acesso restrito. Utilizamos métodos de segurança modernos para proteger as suas informações contra acessos não autorizados.</p>

      <h3>4. Os Seus Direitos</h3>
      <p>De acordo com a LGPD, tem o direito de aceder, corrigir ou solicitar a eliminação dos seus dados. Para qualquer questão relacionada com a sua privacidade, entre em contacto com a administração através do e-mail de suporte.</p>
      
      <hr style={{ margin: '40px 0', border: '0', borderTop: `1px solid ${theme.cardLight}` }} />
      <p style={{ fontSize: '13px', color: theme.textMuted }}>Última atualização: Março de 2026</p>
    </div>
    </div>
  );
};

export default Privacidade;