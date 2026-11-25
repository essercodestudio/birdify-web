// frontend/src/utils/useGoBack.js
// "Voltar" inteligente (2026-11-24): volta pra tela de onde a pessoa veio
// (histórico do próprio app). Se ela abriu a tela direto por um link — sem
// tela anterior no app — vai pro destino padrão informado.
//
// Uso: const goBack = useGoBack("/torneios");  <button onClick={goBack}>
import { useCallback } from "react";
import { useNavigate } from "react-router-dom";

export function useGoBack(fallback = "/") {
  const navigate = useNavigate();
  return useCallback(() => {
    // react-router guarda o índice da entrada em history.state.idx;
    // idx > 0 = existe tela anterior dentro do app.
    const idx = window.history.state?.idx;
    if (typeof idx === "number" && idx > 0) navigate(-1);
    else navigate(fallback, { replace: true });
  }, [navigate, fallback]);
}
