// backend/utils/passwordPolicy.js
// Regra única de senha (auditoria 2026-12-09). Antes o servidor aceitava
// qualquer tamanho — só o front pedia 6. Vale para cadastro, redefinição e
// admin criado pelo Super Admin. Contas existentes não são afetadas.
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 72; // limite do bcrypt: além disso os bytes são ignorados

const COMMON = new Set([
  "12345678", "123456789", "1234567890", "87654321", "11111111", "00000000",
  "password", "senha123", "senha1234", "qwerty123", "abc12345", "birdify1",
  "birdify123", "golfe123", "golf1234",
]);

// Devolve a mensagem de erro, ou null se a senha serve.
function passwordError(password, email) {
  const p = String(password || "");
  if (p.length < MIN_PASSWORD) return `A senha precisa ter pelo menos ${MIN_PASSWORD} caracteres.`;
  if (Buffer.byteLength(p, "utf8") > MAX_PASSWORD) return `A senha pode ter no máximo ${MAX_PASSWORD} caracteres.`;
  if (COMMON.has(p.toLowerCase())) return "Essa senha é muito fácil de adivinhar. Escolha outra.";
  if (email && p.toLowerCase() === String(email).toLowerCase()) return "A senha não pode ser igual ao e-mail.";
  return null;
}

module.exports = { passwordError, MIN_PASSWORD };
