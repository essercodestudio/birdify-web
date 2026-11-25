// frontend/src/components/BackButton.js
// Botão "voltar" padrão do modo A: círculo de 44px (alvo de toque mínimo),
// chevron, rótulo acessível. Usa o voltar inteligente: volta pra tela
// anterior do app; se a pessoa entrou direto por link, vai pro `fallback`.
import React from "react";
import { LuChevronLeft } from "react-icons/lu";
import { useGoBack } from "../utils/useGoBack";

export default function BackButton({ fallback = "/", label = "Voltar", onClick, style }) {
  const goBack = useGoBack(fallback);
  return (
    <button
      type="button"
      onClick={onClick || goBack}
      aria-label={label}
      title={label}
      style={{
        width: 44, height: 44, borderRadius: 22, border: "none", flexShrink: 0,
        backgroundColor: "#1e293b", color: "#f8fafc", cursor: "pointer",
        display: "inline-flex", alignItems: "center", justifyContent: "center",
        ...style,
      }}
    >
      <LuChevronLeft size={22} aria-hidden />
    </button>
  );
}
