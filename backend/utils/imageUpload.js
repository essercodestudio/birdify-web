// backend/utils/imageUpload.js
// Segurança de upload de imagem (auditoria 2026-12-09).
//
// PROBLEMA QUE ISTO FECHA: o multer só via o Content-Type declarado pelo
// cliente e o arquivo era salvo com a extensão do nome original. Um jogador
// logado podia mandar "x.html" (ou um .svg com <script>) dizendo ser
// image/png; o arquivo ia pra /uploads, servido no mesmo domínio do app, e
// quem abrisse o link tinha o token do localStorage roubado (XSS armazenado).
//
// REGRAS:
//   1. Só jpeg/png/webp/gif. SVG nunca (pode conter script).
//   2. A extensão gravada vem do tipo validado, nunca do nome original.
//   3. Depois de salvo, os primeiros bytes precisam bater com uma assinatura
//      de imagem real; senão o arquivo é apagado e a requisição recebe 400.
const fs = require("fs");

const EXT_BY_MIME = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
};

function imageFileFilter(allowedMimes = Object.keys(EXT_BY_MIME)) {
  return (req, file, cb) => {
    if (allowedMimes.includes(file.mimetype) && EXT_BY_MIME[file.mimetype]) {
      cb(null, true);
    } else {
      const err = new Error("Envie uma imagem .jpg, .png ou .webp.");
      err.code = "INVALID_IMAGE";
      cb(err);
    }
  };
}

// Extensão segura a partir do tipo (só chamada depois do fileFilter).
function safeImageExt(file) {
  return EXT_BY_MIME[file.mimetype] || ".jpg";
}

function detectImage(buf) {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length >= 8 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.length >= 6 && /^GIF8[79]a$/.test(buf.slice(0, 6).toString("latin1"))) return "image/gif";
  if (buf.length >= 12 && buf.slice(0, 4).toString("latin1") === "RIFF" && buf.slice(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}

// Middleware pra rodar logo depois de upload.single(...): confere o conteúdo.
async function verifyUploadedImage(req, res, next) {
  if (!req.file) return next();
  try {
    const fh = await fs.promises.open(req.file.path, "r");
    const buf = Buffer.alloc(12);
    let bytesRead = 0;
    try {
      ({ bytesRead } = await fh.read(buf, 0, 12, 0));
    } finally {
      await fh.close();
    }
    if (!detectImage(buf.slice(0, bytesRead))) {
      await fs.promises.unlink(req.file.path).catch(() => {});
      return res.status(400).json({ error: "O arquivo enviado não é uma imagem válida." });
    }
    next();
  } catch (err) {
    console.error("Erro ao validar imagem enviada:", err);
    await fs.promises.unlink(req.file.path).catch(() => {});
    res.status(500).json({ error: "Erro interno no servidor." });
  }
}

module.exports = { imageFileFilter, safeImageExt, verifyUploadedImage, detectImage, EXT_BY_MIME };
