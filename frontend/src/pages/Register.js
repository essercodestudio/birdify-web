import React, { useState, useContext } from "react";
import { useBirdifyTheme } from "../hooks/useBirdifyTheme";
import api from "../services/api";
import { useNavigate, Link } from "react-router-dom";
import { LuEye, LuEyeOff } from "react-icons/lu";
import { ThemeContext } from "../App";
import logoImg from "../assets/logo_birdify.png";
import { mediaUrl } from "../services/media";
import BackButton from "../components/BackButton";

function Register() {
  const navigate = useNavigate();
  const clubTheme = useContext(ThemeContext) || {};

  const [formData, setFormData] = useState({
    name: "",
    email: "",
    password: "",
    gender: "M",
  });

  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const birdTheme = useBirdifyTheme();

  const theme = { ...birdTheme, gold: birdTheme.goldText,
    bg: birdTheme.bg,
    card: birdTheme.card,
    cardLight: birdTheme.cardLight,
    accent: clubTheme?.primary_color || birdTheme.accent,
    
    textMain: birdTheme.textMain,
    textMuted: birdTheme.textMuted,
    
  };

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    if (!acceptedTerms) {
      alert("Você precisa aceitar a Política de Privacidade para continuar.");
      return;
    }

    try {
      await api.post("/auth/register", {
        ...formData,
        role: "PLAYER",
      });
      alert("Conta criada com sucesso! Faça login.");
      navigate("/login");
    } catch (error) {
      alert(error.response?.data?.message || "Erro ao criar conta.");
    }
  };

  const styles = {
    container: {
      display: "flex",
      justifyContent: "center",
      alignItems: "center",
      minHeight: "100vh",
      backgroundColor: theme.bg,
      color: theme.textMain,
      
      padding: "20px",
    },
    formBox: {
      backgroundColor: theme.card,
      padding: "40px",
      borderRadius: "24px",
      boxShadow: "0 25px 50px -12px rgba(0,0,0,0.5)",
      width: "100%",
      maxWidth: "400px",
      textAlign: "center",
      border: `1px solid ${theme.cardLight}`,
    },
    logoContainer: {
      marginBottom: "15px",
      display: "flex",
      justifyContent: "center",
    },
    logoImage: {
      height: "90px",
      width: "auto",
      filter: "drop-shadow(0px 4px 10px rgba(0,0,0,0.3))",
    },
    subtitle: {
      color: theme.textMuted,
      fontSize: "14px",
      marginBottom: "25px",
    },
    label: {
      display: "block",
      textAlign: "left",
      fontSize: "11px",
      fontWeight: "bold",
      color: theme.textMuted,
      marginBottom: "5px",
      marginLeft: "5px",
      textTransform: "uppercase",
      letterSpacing: "0.5px",
    },
    input: {
      width: "100%",
      padding: "14px",
      marginBottom: "15px",
      borderRadius: "12px",
      border: `2px solid ${theme.cardLight}`,
      backgroundColor: theme.bg,
      color: "white",
      boxSizing: "border-box",
      outline: "none",
      fontSize: "15px",
    },
    select: {
      width: "100%",
      padding: "14px",
      marginBottom: "20px",
      borderRadius: "12px",
      border: `2px solid ${theme.cardLight}`,
      backgroundColor: theme.bg,
      color: "white",
      appearance: "none",
      cursor: "pointer",
      outline: "none",
    },
    checkboxContainer: {
      display: "flex",
      alignItems: "flex-start",
      textAlign: "left",
      gap: "10px",
      marginBottom: "20px",
      padding: "0 5px",
    },
    button: {
      width: "100%",
      padding: "16px",
      backgroundColor: acceptedTerms ? theme.accent : theme.border,
      color: acceptedTerms ? theme.bg : theme.textSub,
      border: "none",
      borderRadius: "12px",
      cursor: acceptedTerms ? "pointer" : "not-allowed",
      fontWeight: "800",
      fontSize: "16px",
      marginTop: "10px",
      transition: "all 0.3s ease",
    },
    footer: {
      marginTop: "25px",
      borderTop: `1px solid ${theme.cardLight}`,
      paddingTop: "20px",
    },
    link: {
      color: theme.gold,
      textDecoration: "none",
      fontSize: "14px",
      fontWeight: "600",
    },
  };

  return (
    <div style={styles.container}>
      <div style={styles.formBox}>
        <div style={{ display: "flex", marginBottom: 8 }}>
          <BackButton fallback="/login" label="Voltar para o login" />
        </div>
        <div style={styles.logoContainer}>
          <img
            src={clubTheme?.logo_url ? mediaUrl(clubTheme.logo_url) : logoImg}
            alt={`${clubTheme?.name || "Birdify"} Logo`}
            style={styles.logoImage}
          />
        </div>

        <p style={styles.subtitle}>Crie seu perfil de jogador</p>

        <form onSubmit={handleRegister}>
          <span style={styles.label}>Nome Completo</span>
          <input
            type="text"
            name="name"
            placeholder="Ex: Tiger Woods"
            value={formData.name}
            onChange={handleChange}
            style={styles.input}
            required
          />

          <span style={styles.label}>E-mail</span>
          <input
            type="email"
            name="email"
            placeholder="seu@email.com"
            value={formData.email}
            onChange={handleChange}
            style={styles.input}
            required
          />

          <span style={styles.label}>Senha</span>
          <div style={{ position: "relative", marginBottom: "15px" }}>
            <input
              type={showPassword ? "text" : "password"}
              name="password"
              placeholder="Mínimo 8 caracteres"
              value={formData.password}
              onChange={handleChange}
              style={{ ...styles.input, marginBottom: 0, paddingRight: "48px" }}
              required
              minLength={8}
              maxLength={72}
              autoComplete="new-password"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
              tabIndex={-1}
              style={{
                position: "absolute", right: "12px", top: "50%",
                transform: "translateY(-50%)",
                background: "none", border: "none", cursor: "pointer",
                color: theme.textMuted, padding: 4, display: "flex",
              }}
            >
              {showPassword ? <LuEyeOff size={20} /> : <LuEye size={20} />}
            </button>
          </div>

          <div style={{ textAlign: "left" }}>
            <span style={styles.label}>Gênero (Categorias)</span>
            <select
              name="gender"
              value={formData.gender}
              onChange={handleChange}
              style={styles.select}
            >
              <option value="M">Masculino</option>
              <option value="F">Feminino</option>
            </select>
          </div>

          <div style={styles.checkboxContainer}>
            <input
              type="checkbox"
              id="acceptedTerms"
              checked={acceptedTerms}
              onChange={(e) => setAcceptedTerms(e.target.checked)}
              style={{ marginTop: "4px", cursor: "pointer" }}
            />
            <label
              htmlFor="acceptedTerms"
              style={{
                fontSize: "13px",
                color: theme.textMuted,
                cursor: "pointer",
              }}
            >
              Eu li e aceito a{" "}
              <Link
                to="/privacidade"
                target="_blank"
                style={{
                  color: theme.accentText,
                  textDecoration: "none",
                  fontWeight: "bold",
                }}
              >
                Política de Privacidade
              </Link>{" "}
              e autorizo o uso dos meus dados.
            </label>
          </div>

          <button type="submit" style={styles.button} disabled={!acceptedTerms}>
            CRIAR CONTA AGORA
          </button>
        </form>

        <div style={styles.footer}>
          <span style={{ color: theme.textMuted, fontSize: "14px" }}>
            Já possui cadastro?{" "}
          </span>
          <Link to="/login" style={styles.link}>
            Faça Login
          </Link>
        </div>
      </div>
    </div>
  );
}

export default Register;
