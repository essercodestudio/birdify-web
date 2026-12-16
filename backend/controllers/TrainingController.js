// SQL necessário para habilitar UPSERT atômico (rodar uma vez no banco):
// ALTER TABLE training_scores
//   ADD UNIQUE KEY uq_training_score (group_id, user_id, hole_number);

const crypto        = require("crypto");
const db            = require("../db");
const socketService = require("../services/socketService");
const { readSettings } = require("../utils/trainingSettings");

function generateCode(len = 3) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let code = "";
  for (let i = 0; i < len; i++)
    code += chars[crypto.randomInt(chars.length)];
  return code;
}

const clubId = (req) => req.club?.id || 1;
// Sala do ranking é por clube: um score num clube não recarrega o ranking dos outros.
const rankingRoom = (cid) => `training:ranking:${cid}`;

async function userAlreadyInGroup(userId, cid) {
  const [[{ cnt }]] = await db.execute(
    `SELECT COUNT(*) AS cnt
     FROM training_groups tg
     JOIN training_participants tp ON tp.group_id = tg.id
     WHERE tp.user_id = ? AND tg.club_id = ?
       AND tp.confirmation_status <> 'recusado'
       AND DATE(tg.created_at) = CURDATE()
       AND tg.status IN ('aguardando', 'ativo')`,
    [userId, cid],
  );
  return cnt > 0;
}

exports.createTable = async (req, res) => {
  try {
    const { course_id, starting_hole } = req.body;
    const creator_id = req.user.id;
    const cid = clubId(req);

    if (await userAlreadyInGroup(creator_id, cid))
      return res.status(409).json({ message: "Você já está em um treino em andamento." });

    const [[course]] = await db.execute(
      "SELECT name FROM courses WHERE id = ? AND club_id = ?",
      [course_id, cid],
    );
    if (!course) return res.status(400).json({ message: "Campo inválido para este clube." });
    const courseName = course.name;
    const now = new Date();
    const dd   = String(now.getDate()).padStart(2, "0");
    const mm   = String(now.getMonth() + 1).padStart(2, "0");
    const yyyy = now.getFullYear();
    const group_name = `Treino ${courseName} - ${dd}/${mm}/${yyyy}`;

    // Retry contra colisão do UNIQUE (access_code global, 36^3 = 46k combos).
    let access_code = null, groupId = null, attempts = 0;
    while (attempts < 20) {
      const candidate = generateCode();
      try {
        const [result] = await db.execute(
          `INSERT INTO training_groups (club_id, creator_id, course_id, group_name, access_code, starting_hole, status)
           VALUES (?, ?, ?, ?, ?, ?, 'aguardando')`,
          [cid, creator_id, course_id, group_name, candidate, starting_hole || 1],
        );
        access_code = candidate;
        groupId = result.insertId;
        break;
      } catch (e) {
        if (e.code === "ER_DUP_ENTRY") { attempts++; continue; }
        throw e;
      }
    }
    if (!groupId) return res.status(503).json({ error: "Não foi possível gerar código único. Tente novamente." });

    await db.execute(
      "INSERT INTO training_participants (group_id, user_id) VALUES (?, ?)",
      [groupId, creator_id],
    );

    res.json({ groupId, access_code, group_name, starting_hole: starting_hole || 1, course_id, creator_id });
  } catch (error) {
    console.error("Erro ao criar mesa de treino:", error);
    res.status(500).json({ error: "Erro interno no servidor." });
  }
};

exports.joinTable = async (req, res) => {
  try {
    const { access_code } = req.body;
    const user_id = req.user.id;
    const cid     = clubId(req);
    const cleanCode = (access_code || "").trim().toUpperCase();

    const [groups] = await db.execute(
      `SELECT * FROM training_groups WHERE access_code = ? AND club_id = ?`,
      [cleanCode, cid],
    );

    if (groups.length === 0)
      return res.status(404).json({ message: "Código inválido." });
    if (groups[0].status === "ativo")
      return res.status(403).json({ message: "O treino já começou. A sala está trancada." });
    if (groups[0].status === "finalizado")
      return res.status(403).json({ message: "Este treino já foi finalizado." });
    if (groups[0].status === "cancelado")
      return res.status(403).json({ message: "Este treino foi cancelado." });

    const group = groups[0];

    const [existing] = await db.execute(
      "SELECT * FROM training_participants WHERE group_id = ? AND user_id = ?",
      [group.id, user_id],
    );

    if (existing.length > 0 && existing[0].confirmation_status !== "confirmado") {
      // Foi adicionado pelo marcador (ou tinha recusado) e agora entrou pelo
      // código por conta própria: isso já é a confirmação.
      await db.execute(
        `UPDATE training_participants SET confirmation_status = 'confirmado', responded_at = NOW()
          WHERE group_id = ? AND user_id = ?`,
        [group.id, user_id],
      );
    }

    if (existing.length === 0) {
      if (await userAlreadyInGroup(user_id, cid))
        return res.status(409).json({ message: "Você já está em um treino em andamento." });

      const [[{ cnt }]] = await db.execute(
        "SELECT COUNT(*) AS cnt FROM training_participants WHERE group_id = ? AND confirmation_status <> 'recusado'",
        [group.id],
      );
      if (cnt >= 4)
        return res.status(400).json({ message: "Mesa lotada! Máximo de 4 jogadores." });

      await db.execute(
        "INSERT INTO training_participants (group_id, user_id) VALUES (?, ?)",
        [group.id, user_id],
      );

      // Busca nome do jogador para broadcast
      const [[user]] = await db.execute("SELECT name FROM users WHERE id = ?", [user_id]);
      socketService.emitToRoom(`training:${group.id}`, "training:player_joined", {
        group_id: group.id, user_id, user_name: user?.name || "",
      });
    }

    res.json({ table: group });
  } catch (error) {
    console.error("Erro ao entrar na mesa:", error);
    res.status(500).json({ error: "Erro interno no servidor." });
  }
};

exports.leaveGroup = async (req, res) => {
  try {
    const { group_id } = req.body;
    const user_id = req.user.id;

    const [groups] = await db.execute(
      "SELECT creator_id, status FROM training_groups WHERE id = ? AND club_id = ?",
      [group_id, clubId(req)],
    );

    if (groups.length === 0)
      return res.status(404).json({ message: "Grupo não encontrado." });
    if (groups[0].creator_id === user_id)
      return res.status(403).json({ message: "O criador não pode sair. Use Excluir Treino." });
    if (groups[0].status !== "aguardando")
      return res.status(403).json({ message: "Não é possível sair de um treino em andamento." });

    await db.execute(
      "DELETE FROM training_participants WHERE group_id = ? AND user_id = ?",
      [group_id, user_id],
    );

    // A sala de espera de quem ficou atualiza na hora (2026-12-15).
    socketService.emitToRoom(`training:${group_id}`, "training:player_left", { group_id: Number(group_id), user_id });

    res.json({ message: "Saiu do grupo." });
  } catch (error) {
    console.error("Erro ao sair do grupo:", error);
    res.status(500).json({ error: "Erro interno no servidor." });
  }
};

// Cancelar treino em qualquer etapa (aguardando OU ativo) — só o criador.
// 'finalizado' fica intocável (o cartão foi assinado e virou histórico do
// ranking); 'cancelado' é idempotente. Além do UPDATE, emitimos socket
// pros participantes saírem da tela sem precisar de F5.
exports.deleteGroup = async (req, res) => {
  try {
    const { group_id } = req.body;
    const creator_id = req.user.id;
    const cid = clubId(req);

    // Pega status atual pra dar mensagem específica em vez de 403 genérico
    const [rows] = await db.execute(
      "SELECT status FROM training_groups WHERE id = ? AND creator_id = ? AND club_id = ?",
      [group_id, creator_id, cid],
    );
    if (rows.length === 0)
      return res.status(403).json({ message: "Acesso negado ou treino não encontrado." });

    const currentStatus = rows[0].status;
    if (currentStatus === "finalizado")
      return res.status(409).json({ message: "Treino já finalizado não pode ser excluído." });
    if (currentStatus === "cancelado")
      return res.json({ message: "Treino já estava cancelado." });

    const [result] = await db.execute(
      `UPDATE training_groups SET status = 'cancelado'
       WHERE id = ? AND creator_id = ? AND club_id = ? AND status IN ('aguardando','ativo')`,
      [group_id, creator_id, cid],
    );

    if (result.affectedRows === 0)
      return res.status(409).json({ message: "Treino mudou de estado — recarregue a tela." });

    // Notifica sala aberta — jogador na tela do scorecard sai sem F5.
    // Ranking do dia também recalcula (o treino sai do IN ('ativo','finalizado')).
    socketService.emitToRoom(`training:${group_id}`, "training:cancelled", {
      group_id, by_creator: true,
    });
    socketService.emitToRoom(rankingRoom(clubId(req)), "training:ranking_updated", { group_id });

    res.json({ message: "Treino cancelado." });
  } catch (error) {
    console.error("Erro ao excluir treino:", error);
    res.status(500).json({ error: "Erro interno no servidor." });
  }
};

// Só quem está no treino (e não recusou) vê a sala, o código de acesso e as
// tacadas (2026-12-15). Antes qualquer jogador do clube abria pela URL.
async function isParticipant(groupId, userId) {
  const [rows] = await db.execute(
    "SELECT 1 FROM training_participants WHERE group_id = ? AND user_id = ? AND confirmation_status <> 'recusado' LIMIT 1",
    [groupId, userId],
  );
  return rows.length > 0;
}

exports.getTableDetails = async (req, res) => {
  try {
    const { groupId } = req.params;

    const [groups] = await db.execute(
      "SELECT * FROM training_groups WHERE id = ? AND club_id = ?",
      [groupId, clubId(req)],
    );

    if (groups.length === 0)
      return res.status(404).json({ message: "Mesa não encontrada." });
    if (!(await isParticipant(groupId, req.user.id)))
      return res.status(403).json({ message: "Você não participa deste treino." });

    const [participants] = await db.execute(
      `SELECT u.id, u.name, u.gender, COALESCE(tp.handicap, 0) AS handicap,
              tp.confirmation_status, tp.added_by
       FROM training_participants tp
       JOIN users u ON tp.user_id = u.id
       WHERE tp.group_id = ? AND tp.confirmation_status <> 'recusado'
       ORDER BY tp.joined_at ASC`,
      [groupId],
    );

    // Configuração do clube (2026-12-15): o marcador só vê o modal de handicap
    // se o admin pediu.
    const { ask_handicap } = readSettings(req.club);
    res.json({ ...groups[0], players: participants, ask_handicap });
  } catch (error) {
    console.error("Erro ao buscar mesa:", error);
    res.status(500).json({ error: "Erro interno no servidor." });
  }
};

// UPSERT atômico — elimina race condition do DELETE+INSERT anterior
exports.saveScore = async (req, res) => {
  // Força conversão para inteiro — MySQL2 pode enviar strings do body JSON
  // e o UNIQUE KEY (group_id, user_id, hole_number) falha silenciosamente com tipo errado
  const group_id    = Number(req.body.group_id);
  const user_id     = Number(req.body.user_id);   // jogador alvo do score
  const hole_number = Number(req.body.hole_number);
  const strokes     = Number(req.body.strokes);
  const caller_id   = req.user.id;                // quem está fazendo a requisição

  try {
    if (!group_id || !user_id || !Number.isInteger(hole_number) || !Number.isInteger(strokes))
      return res.status(400).json({ error: "Dados incompletos ou inválidos." });
    if (strokes < 1 || strokes > 20)
      return res.status(400).json({ error: "Número de tacadas inválido (1 a 20)." });

    // O grupo precisa ser deste clube e estar em andamento: treino finalizado
    // ou cancelado não aceita mais score.
    const [[group]] = await db.execute(
      "SELECT status, course_id FROM training_groups WHERE id = ? AND club_id = ?",
      [group_id, clubId(req)],
    );
    if (!group) return res.status(404).json({ error: "Treino não encontrado." });
    if (group.status !== "ativo")
      return res.status(409).json({ error: "Este treino não está em andamento." });

    const [[{ holes }]] = await db.execute(
      "SELECT COUNT(*) AS holes FROM holes WHERE course_id = ?",
      [group.course_id],
    );
    const maxHole = holes > 0 ? holes : 18;
    if (hole_number < 1 || hole_number > maxHole)
      return res.status(400).json({ error: "Buraco inválido." });

    // Quem chama e o jogador do score precisam ser participantes do grupo.
    const [members] = await db.execute(
      `SELECT user_id FROM training_participants
        WHERE group_id = ? AND user_id IN (?, ?) AND confirmation_status <> 'recusado'`,
      [group_id, caller_id, user_id],
    );
    const ids = new Set(members.map((m) => Number(m.user_id)));
    if (!ids.has(caller_id)) return res.status(403).json({ error: "Acesso negado." });
    if (!ids.has(user_id)) return res.status(400).json({ error: "Jogador não está neste treino." });

    await db.execute(
      `INSERT INTO training_scores (group_id, user_id, hole_number, strokes)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE strokes = VALUES(strokes)`,
      [group_id, user_id, hole_number, strokes],
    );

    // savedAt permite ao cliente descartar broadcasts fora de ordem — quando
    // o usuário marca dois scores rápidos no mesmo (user, hole), o segundo
    // POST pode responder antes do primeiro chegar via socket e reverter o
    // valor. Comparando savedAt com o timestamp local do último clique, a UI
    // ignora o broadcast obsoleto.
    const savedAt = Date.now();
    socketService.emitToRoom(`training:${group_id}`, "training:score_saved", {
      group_id, user_id, hole_number, strokes, savedAt,
    });
    socketService.emitToRoom(rankingRoom(clubId(req)), "training:ranking_updated", { group_id });

    res.json({ ok: true, strokes, hole: hole_number, savedAt });
  } catch (error) {
    console.error("[saveScore] ERRO:", error.message, { group_id, user_id, hole_number, strokes });
    res.status(500).json({ error: "Erro interno no servidor." });
  }
};

exports.getScores = async (req, res) => {
  try {
    const { groupId } = req.params;
    const [[owned]] = await db.execute(
      "SELECT id FROM training_groups WHERE id = ? AND club_id = ?",
      [groupId, clubId(req)],
    );
    if (!owned) return res.status(404).json({ error: "Treino não encontrado." });
    if (!(await isParticipant(groupId, req.user.id)))
      return res.status(403).json({ error: "Você não participa deste treino." });
    const [results] = await db.execute(
      `SELECT ts.user_id, ts.hole_number, ts.strokes
         FROM training_scores ts
         JOIN training_groups tg ON tg.id = ts.group_id
        WHERE ts.group_id = ? AND tg.club_id = ?`,
      [groupId, clubId(req)],
    );
    res.json(results);
  } catch (error) {
    console.error("Erro ao buscar scores de treino:", error);
    res.status(500).json({ error: "Erro interno no servidor." });
  }
};

// Handicaps declarados na sala de espera — mesmo modelo do torneio: o criador
// informa o HC de cada atleta antes de iniciar. Alimenta o NET e as categorias
// (M1-M4 / F1-F3) do ranking do dia.
exports.saveHandicaps = async (req, res) => {
  const group_id = Number(req.body.group_id);
  const players_data = req.body.players_data;
  const caller_id = req.user.id;

  try {
    if (!group_id || !Array.isArray(players_data) || players_data.length === 0)
      return res.status(400).json({ error: "Dados incompletos." });

    const [groups] = await db.execute(
      "SELECT id FROM training_groups WHERE id = ? AND club_id = ?",
      [group_id, clubId(req)],
    );
    if (groups.length === 0)
      return res.status(404).json({ error: "Mesa não encontrada." });

    // Só participante do grupo pode salvar (mesma regra do saveScore)
    const [[{ cnt }]] = await db.execute(
      "SELECT COUNT(*) AS cnt FROM training_participants WHERE group_id = ? AND user_id = ? AND confirmation_status <> 'recusado'",
      [group_id, caller_id],
    );
    if (cnt === 0) return res.status(403).json({ error: "Acesso negado." });

    for (const p of players_data) {
      const hc = parseFloat(p.handicap);
      if (isNaN(hc) || hc < 0 || hc > 54)
        return res.status(400).json({ error: "Handicap inválido (0 a 54)." });
      await db.execute(
        "UPDATE training_participants SET handicap = ? WHERE group_id = ? AND user_id = ?",
        [hc, group_id, Number(p.user_id)],
      );
    }

    res.json({ ok: true });
  } catch (error) {
    console.error("Erro ao salvar handicaps do treino:", error);
    res.status(500).json({ error: "Erro interno no servidor." });
  }
};

exports.startTraining = async (req, res) => {
  try {
    const { group_id } = req.body;
    const creator_id = req.user.id;

    const [result] = await db.execute(
      `UPDATE training_groups SET status = 'ativo'
       WHERE id = ? AND club_id = ? AND creator_id = ? AND status = 'aguardando'`,
      [group_id, clubId(req), creator_id],
    );

    if (result.affectedRows === 0)
      return res.status(400).json({ message: "Grupo não encontrado ou treino já iniciado." });

    socketService.emitToRoom(`training:${group_id}`, "training:started", { group_id });
    socketService.emitToRoom(rankingRoom(clubId(req)), "training:ranking_updated", { group_id });

    res.json({ message: "Treino iniciado!" });
  } catch (error) {
    console.error("Erro ao iniciar treino:", error);
    res.status(500).json({ error: "Erro interno no servidor." });
  }
};

exports.finishTraining = async (req, res) => {
  const group_id   = Number(req.body.group_id);
  const creator_id = req.user.id;
  const cid        = clubId(req);
  // Treino rápido (2026-12-15): o marcador pode encerrar sem completar o
  // percurso (ex.: só 9 buracos), depois de confirmar na tela. Sem essa flag
  // o servidor continua recusando cartão incompleto (Bug B).
  const allowIncomplete = req.body.allow_incomplete === true;

  try {
    if (!group_id) return res.status(400).json({ error: "group_id ausente." });

    // Bug B — 2026-08-13: validação server-side de completude. Antes o backend
    // só marcava status='finalizado' sem checar se todos os atletas tinham
    // marcado todos os buracos. Se algum passasse pela validação client-side
    // (skip por bug/manipulação), gravava treino incompleto no ranking.
    const [[group]] = await db.execute(
      "SELECT course_id, status FROM training_groups WHERE id = ? AND club_id = ? AND creator_id = ?",
      [group_id, cid, creator_id],
    );
    if (!group) {
      return res.status(403).json({ message: "Acesso negado ou treino não encontrado." });
    }
    if (group.status !== "ativo") {
      return res.status(409).json({ message: "Este treino não está em andamento." });
    }

    const [[{ hole_count }]] = await db.execute(
      "SELECT COUNT(*) AS hole_count FROM holes WHERE course_id = ?",
      [group.course_id],
    );
    const expected = hole_count > 0 ? hole_count : 18;

    const [participants] = await db.execute(
      `SELECT tp.user_id, u.name,
              COUNT(ts.hole_number) AS holes_played
         FROM training_participants tp
         JOIN users u ON u.id = tp.user_id
         LEFT JOIN training_scores ts
                ON ts.group_id  = tp.group_id
               AND ts.user_id   = tp.user_id
               AND ts.hole_number BETWEEN 1 AND ?
        WHERE tp.group_id = ? AND tp.confirmation_status <> 'recusado'
        GROUP BY tp.user_id, u.name`,
      [expected, group_id],
    );

    const missing = [];
    for (const p of participants) {
      if (Number(p.holes_played) < expected) {
        const [rows] = await db.execute(
          `SELECT hole_number FROM training_scores
            WHERE group_id = ? AND user_id = ? AND hole_number BETWEEN 1 AND ?`,
          [group_id, p.user_id, expected],
        );
        const have = new Set(rows.map(r => Number(r.hole_number)));
        const holes = [];
        for (let h = 1; h <= expected; h++) if (!have.has(h)) holes.push(h);
        missing.push({ user_id: p.user_id, name: p.name, missing_holes: holes });
      }
    }

    if (missing.length > 0 && allowIncomplete) {
      const [[{ n }]] = await db.execute(
        "SELECT COUNT(*) AS n FROM training_scores WHERE group_id = ? AND strokes > 0",
        [group_id],
      );
      if (Number(n) === 0) {
        return res.status(400).json({ error: "Nenhum buraco foi marcado. Marque pelo menos um buraco ou cancele o treino." });
      }
    } else if (missing.length > 0) {
      return res.status(400).json({
        code: "TRAINING_INCOMPLETE",
        error: "Treino incompleto — não pode ser finalizado.",
        expected_holes: expected,
        missing,
      });
    }

    const [result] = await db.execute(
      `UPDATE training_groups SET status = 'finalizado'
       WHERE id = ? AND club_id = ? AND creator_id = ? AND status = 'ativo'`,
      [group_id, cid, creator_id],
    );

    if (result.affectedRows === 0) {
      return res.status(403).json({ message: "Acesso negado ou treino não encontrado." });
    }

    socketService.emitToRoom(`training:${group_id}`, "training:finished", { group_id });
    socketService.emitToRoom(rankingRoom(clubId(req)), "training:ranking_updated", { group_id });

    res.json({ message: "Treino finalizado!" });
  } catch (error) {
    console.error("[finishTraining] ERRO:", error.message, { group_id, creator_id, cid });
    res.status(500).json({ error: "Erro interno no servidor." });
  }
};

exports.getCurrentGroup = async (req, res) => {
  try {
    const user_id = req.user.id;

    const [rows] = await db.execute(
      `SELECT tg.id AS group_id, tg.status
       FROM training_groups tg
       JOIN training_participants tp ON tp.group_id = tg.id
       WHERE tp.user_id = ? AND tg.club_id = ?
         AND tp.confirmation_status <> 'recusado'
         AND DATE(tg.created_at) = CURDATE()
         AND tg.status IN ('aguardando', 'ativo')
       ORDER BY tg.created_at DESC
       LIMIT 1`,
      [user_id, clubId(req)],
    );

    res.json(rows.length > 0 ? { group_id: rows[0].group_id, status: rows[0].status } : { group_id: null });
  } catch (error) {
    console.error("Erro ao buscar grupo atual:", error);
    res.status(500).json({ error: "Erro interno no servidor." });
  }
};

exports.getOpenLobbies = async (req, res) => {
  try {
    const cid = clubId(req);
    const uid = req.user.id;

    const [rows] = await db.execute(
      `SELECT
         tg.id, tg.group_name, tg.access_code, tg.starting_hole,
         tg.course_id, tg.creator_id,
         u.name  AS creator_name,
         c.name  AS course_name,
         u2.id   AS player_id,
         u2.name AS player_name
       FROM training_groups tg
       JOIN  users u  ON u.id = tg.creator_id
       LEFT JOIN courses c  ON c.id = tg.course_id
       LEFT JOIN training_participants tp ON tp.group_id = tg.id
       LEFT JOIN users u2 ON u2.id = tp.user_id
       WHERE tg.club_id = ?
         AND DATE(tg.created_at) = CURDATE()
         AND tg.status = 'aguardando'
         AND NOT EXISTS (
           SELECT 1 FROM training_participants tp2
           WHERE tp2.group_id = tg.id AND tp2.user_id = ?
         )
       ORDER BY tg.created_at DESC, tp.joined_at ASC`,
      [cid, uid],
    );

    const lobbyMap = rows.reduce((acc, r) => {
      if (!acc.has(r.id)) {
        acc.set(r.id, {
          id: r.id, group_name: r.group_name, access_code: r.access_code,
          starting_hole: r.starting_hole, course_id: r.course_id,
          creator_id: r.creator_id, creator_name: r.creator_name,
          course_name: r.course_name, players: [],
        });
      }
      if (r.player_id) {
        const lobby = acc.get(r.id);
        if (!lobby.players.some((p) => p.id === r.player_id))
          lobby.players.push({ id: r.player_id, name: r.player_name });
      }
      return acc;
    }, new Map());

    const lobbies = Array.from(lobbyMap.values()).map((l) => ({ ...l, player_count: l.players.length }));
    res.json(lobbies);
  } catch (error) {
    console.error("Erro ao buscar lobbies:", error);
    res.status(500).json({ error: "Erro interno no servidor." });
  }
};

// Ranking do dia é um só (decisão 2026-12-02: sem "ao vivo" x "oficial").
// Parceiro adicionado pelo marcador já entra valendo; só fica de fora quem foi
// recusado/removido (linhas legadas da Onda 3). Fragmento fixo, nunca input do cliente.
const rankingStatusFilter = () => "tp.confirmation_status <> 'recusado'";

// Versão pública do ranking do dia — mesma agregação, sem dados pessoais
// sensíveis (gender/handicap). Alimenta a rota pública /treino/:groupId/ranking
// que qualquer pessoa (mesmo sem login) pode abrir pra acompanhar.
// Não expõe categorias por HCP (que dependem dos dois campos removidos).
exports.getDailyRankingPublic = async (req, res) => {
  try {
    const cid = clubId(req);

    const [ranking] = await db.execute(
      `SELECT
         tg.id                                                      AS group_id,
         tg.group_name,
         tg.course_id,
         tg.status                                                  AS group_status,
         u.id,
         u.name,
         tp.confirmation_status,
         COALESCE(SUM(ts.strokes), 0)                               AS total_strokes,
         COUNT(DISTINCT ts.hole_number)                             AS holes_played,
         COALESCE(SUM(ts.strokes - COALESCE(h.par, ch.par, 4)), 0) AS score_to_par
       FROM training_groups tg
       JOIN  training_participants tp ON tp.group_id = tg.id
       JOIN  users u  ON u.id = tp.user_id
       LEFT JOIN training_scores ts
         ON ts.group_id = tg.id AND ts.user_id = u.id
       LEFT JOIN holes h
         ON h.course_id = tg.course_id AND h.hole_number = ts.hole_number
       LEFT JOIN course_holes ch
         ON ch.course_id = tg.course_id AND ch.hole_number = ts.hole_number
       WHERE tg.club_id = ?
         AND ${rankingStatusFilter(req)}
         AND DATE(tg.created_at) = CURDATE()
         AND tg.status IN ('ativo', 'finalizado')
       GROUP BY tg.id, tg.group_name, tg.course_id, tg.status, u.id, u.name, tp.confirmation_status
       ORDER BY holes_played DESC, score_to_par ASC, tg.id ASC`,
      [cid],
    );

    const [holeScores] = await db.execute(
      `SELECT ts.user_id, ts.group_id, ts.hole_number, ts.strokes,
              COALESCE(h.par, ch.par, 4) AS hole_par
       FROM training_scores ts
       JOIN training_groups tg ON ts.group_id = tg.id
       JOIN training_participants tp ON tp.group_id = ts.group_id AND tp.user_id = ts.user_id
       LEFT JOIN holes h
         ON h.course_id = tg.course_id AND h.hole_number = ts.hole_number
       LEFT JOIN course_holes ch
         ON ch.course_id = tg.course_id AND ch.hole_number = ts.hole_number
       WHERE tg.club_id = ?
         AND ${rankingStatusFilter(req)}
         AND DATE(tg.created_at) = CURDATE()
         AND tg.status IN ('ativo', 'finalizado')`,
      [cid],
    );

    let holesData = [];
    const courseId = ranking.find((r) => r.course_id)?.course_id;
    if (courseId) {
      try {
        const [holes] = await db.execute(
          "SELECT hole_number, par FROM holes WHERE course_id = ? ORDER BY hole_number",
          [courseId],
        );
        holesData = holes;
      } catch (_) {}
      if (holesData.length === 0) {
        try {
          const [choles] = await db.execute(
            "SELECT hole_number, par FROM course_holes WHERE course_id = ? ORDER BY hole_number",
            [courseId],
          );
          holesData = choles;
        } catch (_) {}
      }
    }

    const userGroupOrder = {};
    ranking.forEach((r) => {
      if (!userGroupOrder[r.id]) userGroupOrder[r.id] = [];
      if (!userGroupOrder[r.id].includes(r.group_id))
        userGroupOrder[r.id].push(r.group_id);
    });

    const labeledRanking = ranking.map((r) => {
      const groups = userGroupOrder[r.id];
      const training_label = groups.length > 1 ? `Treino ${groups.indexOf(r.group_id) + 1}` : null;
      return { ...r, training_label };
    });

    res.json({ ranking: labeledRanking, hole_scores: holeScores, holesData });
  } catch (error) {
    console.error("Erro ao buscar ranking diário público:", error);
    res.status(500).json({ error: "Erro interno no servidor." });
  }
};

exports.getDailyRanking = async (req, res) => {
  try {
    const cid = clubId(req);

    const [ranking] = await db.execute(
      `SELECT
         tg.id                                                      AS group_id,
         tg.group_name,
         tg.course_id,
         tg.status                                                  AS group_status,
         u.id,
         u.name,
         u.gender,
         COALESCE(tp.handicap, 0)                                   AS handicap,
         tp.confirmation_status,
         COALESCE(SUM(ts.strokes), 0)                               AS total_strokes,
         COUNT(DISTINCT ts.hole_number)                             AS holes_played,
         COALESCE(SUM(ts.strokes - COALESCE(h.par, ch.par, 4)), 0) AS score_to_par
       FROM training_groups tg
       JOIN  training_participants tp ON tp.group_id = tg.id
       JOIN  users u  ON u.id = tp.user_id
       LEFT JOIN training_scores ts
         ON ts.group_id = tg.id AND ts.user_id = u.id
       LEFT JOIN holes h
         ON h.course_id = tg.course_id AND h.hole_number = ts.hole_number
       LEFT JOIN course_holes ch
         ON ch.course_id = tg.course_id AND ch.hole_number = ts.hole_number
       WHERE tg.club_id = ?
         AND ${rankingStatusFilter(req)}
         AND DATE(tg.created_at) = CURDATE()
         AND tg.status IN ('ativo', 'finalizado')
       GROUP BY tg.id, tg.group_name, tg.course_id, tg.status, u.id, u.name, u.gender, tp.handicap, tp.confirmation_status
       ORDER BY holes_played DESC, score_to_par ASC, tg.id ASC`,
      [cid],
    );

    const [holeScores] = await db.execute(
      `SELECT ts.user_id, ts.group_id, ts.hole_number, ts.strokes,
              COALESCE(h.par, ch.par, 4) AS hole_par
       FROM training_scores ts
       JOIN training_groups tg ON ts.group_id = tg.id
       JOIN training_participants tp ON tp.group_id = ts.group_id AND tp.user_id = ts.user_id
       LEFT JOIN holes h
         ON h.course_id = tg.course_id AND h.hole_number = ts.hole_number
       LEFT JOIN course_holes ch
         ON ch.course_id = tg.course_id AND ch.hole_number = ts.hole_number
       WHERE tg.club_id = ?
         AND ${rankingStatusFilter(req)}
         AND DATE(tg.created_at) = CURDATE()
         AND tg.status IN ('ativo', 'finalizado')`,
      [cid],
    );

    let holesData = [];
    const courseId = ranking.find((r) => r.course_id)?.course_id;
    if (courseId) {
      try {
        const [holes] = await db.execute(
          "SELECT hole_number, par FROM holes WHERE course_id = ? ORDER BY hole_number",
          [courseId],
        );
        holesData = holes;
      } catch (_) {}

      if (holesData.length === 0) {
        try {
          const [choles] = await db.execute(
            "SELECT hole_number, par FROM course_holes WHERE course_id = ? ORDER BY hole_number",
            [courseId],
          );
          holesData = choles;
        } catch (_) {}
      }
    }

    const userGroupOrder = {};
    ranking.forEach((r) => {
      if (!userGroupOrder[r.id]) userGroupOrder[r.id] = [];
      if (!userGroupOrder[r.id].includes(r.group_id))
        userGroupOrder[r.id].push(r.group_id);
    });

    const labeledRanking = ranking.map((r) => {
      const groups = userGroupOrder[r.id];
      const training_label = groups.length > 1 ? `Treino ${groups.indexOf(r.group_id) + 1}` : null;
      return { ...r, training_label };
    });

    // Abas do ranking escolhidas pelo admin do clube (2026-12-15).
    const { categories } = readSettings(req.club);
    res.json({ ranking: labeledRanking, hole_scores: holeScores, holesData, categories });
  } catch (error) {
    console.error("Erro ao buscar ranking diário:", error);
    res.status(500).json({ error: "Erro interno no servidor." });
  }
};

exports.getTrainingScorecard = async (req, res) => {
  try {
    const { groupId, userId } = req.params;
    const [[owned]] = await db.execute(
      "SELECT id FROM training_groups WHERE id = ? AND club_id = ?",
      [groupId, clubId(req)],
    );
    if (!owned) return res.status(404).json({ error: "Treino não encontrado." });
    let rows = [];
    try {
      const [r] = await db.execute(
        `SELECT ts.hole_number, ts.strokes, COALESCE(h.par, ch.par, 4) AS par
         FROM training_scores ts
         JOIN training_groups tg ON tg.id = ts.group_id
         LEFT JOIN holes h        ON h.course_id = tg.course_id  AND h.hole_number = ts.hole_number
         LEFT JOIN course_holes ch ON ch.course_id = tg.course_id AND ch.hole_number = ts.hole_number
         WHERE ts.group_id = ? AND ts.user_id = ? AND tg.club_id = ?
         ORDER BY ts.hole_number ASC`,
        [groupId, userId, clubId(req)],
      );
      rows = r;
    } catch (_) {
      const [r] = await db.execute(
        `SELECT ts.hole_number, ts.strokes, 4 AS par FROM training_scores ts
           JOIN training_groups tg ON tg.id = ts.group_id
          WHERE ts.group_id = ? AND ts.user_id = ? AND tg.club_id = ?
          ORDER BY ts.hole_number ASC`,
        [groupId, userId, clubId(req)],
      );
      rows = r;
    }
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: "Erro interno no servidor." });
  }
};

exports.getPlayerHistory = async (req, res) => {
  // Onda 4 (2026-11-24): histórico é só do próprio jogador (antes aceitava
  // qualquer :userId da URL) e torneios voltaram a aparecer — a query antiga
  // filtrava status 'finalizado' e lia t.date (inexistente); o erro era
  // engolido e a lista vinha sempre vazia.
  try {
    const me = req.user.id;
    if (Number(req.params.userId) !== Number(me))
      return res.status(403).json({ error: "Acesso negado." });
    const cid = clubId(req);

    const [trainings] = await db.execute(
      `SELECT
         tg.id,
         tg.group_name,
         c.name                                                     AS course_name,
         DATE_FORMAT(tg.created_at, '%d/%m/%Y')                     AS date,
         COALESCE(SUM(ts.strokes), 0)                               AS total_strokes,
         COUNT(DISTINCT ts.hole_number)                             AS holes_played,
         COALESCE(SUM(ts.strokes - COALESCE(h.par, ch.par, 4)), 0) AS score_to_par
       FROM training_groups tg
       JOIN  training_participants tp ON tp.group_id = tg.id AND tp.user_id = ? AND tp.confirmation_status = 'confirmado'
       LEFT JOIN courses c           ON c.id = tg.course_id
       LEFT JOIN training_scores ts  ON ts.group_id = tg.id AND ts.user_id = ?
       LEFT JOIN holes h             ON h.course_id = tg.course_id AND h.hole_number = ts.hole_number
       LEFT JOIN course_holes ch     ON ch.course_id = tg.course_id AND ch.hole_number = ts.hole_number
       WHERE tg.club_id = ? AND tg.status = 'finalizado'
       GROUP BY tg.id, tg.group_name, c.name, tg.created_at
       ORDER BY tg.created_at DESC`,
      [me, me, cid],
    );

    const [tournaments] = await db.execute(
      `SELECT
         t.id,
         t.name,
         t.total_rounds,
         t.modality,
         c.name                                                     AS course_name,
         DATE_FORMAT(t.start_date, '%d/%m/%Y')                      AS date,
         COALESCE(SUM(s.strokes), 0)                                AS total_strokes,
         COUNT(s.id)                                                AS holes_played,
         COALESCE(SUM(s.strokes - COALESCE(h.par, ch.par, 4)), 0)  AS score_to_par
       FROM tournaments t
       JOIN inscriptions i      ON i.tournament_id = t.id AND i.user_id = ?
       LEFT JOIN courses c      ON c.id = t.course_id
       LEFT JOIN scores s       ON s.tournament_id = t.id AND s.user_id = ?
       LEFT JOIN holes h        ON h.course_id = t.course_id AND h.hole_number = s.hole_number
       LEFT JOIN course_holes ch ON ch.course_id = t.course_id AND ch.hole_number = s.hole_number
       WHERE t.club_id = ? AND t.status = 'concluido'
       GROUP BY t.id, t.name, t.total_rounds, t.modality, c.name, t.start_date
       ORDER BY t.start_date DESC`,
      [me, me, cid],
    );

    res.json({ trainings, tournaments });
  } catch (error) {
    console.error("Erro ao buscar histórico:", error);
    res.status(500).json({ error: "Erro interno no servidor." });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// Treino com confirmação (modo A · Onda 3, 2026-11-24)
// O marcador adiciona os parceiros pelo nome (entram 'pendente'); cada um
// confirma ou recusa no próprio app em até CONFIRM_HOURS após a criação do
// treino. Vencido o prazo, fica pendente até o admin decidir.
// ─────────────────────────────────────────────────────────────────────────────
const CONFIRM_HOURS = 48;
const MAX_PLAYERS = 4;

// "Jogador do clube" = já jogou treino ou se inscreveu em torneio deste clube.
// users é global (sem club_id), então este é o recorte que evita expor ou
// aceitar usuários de outros clubes.
const CLUB_PLAYER_SQL = `(
  EXISTS (SELECT 1 FROM training_participants tpx
            JOIN training_groups tgx ON tgx.id = tpx.group_id
           WHERE tpx.user_id = u.id AND tgx.club_id = ?)
  OR EXISTS (SELECT 1 FROM inscriptions ix
               JOIN tournaments tx ON tx.id = ix.tournament_id
              WHERE ix.user_id = u.id AND tx.club_id = ?)
)`;

// GET /training/players/search?q=  — sem q: parceiros recentes do próprio jogador.
exports.searchPlayers = async (req, res) => {
  try {
    const me = req.user.id;
    const cid = clubId(req);
    const q = String(req.query.q || "").trim().slice(0, 60);

    if (q.length < 2) {
      const [recent] = await db.execute(
        `SELECT u.id, u.name, MAX(tg.created_at) AS last_played
           FROM training_participants mine
           JOIN training_groups tg ON tg.id = mine.group_id AND tg.club_id = ?
           JOIN training_participants other
             ON other.group_id = mine.group_id AND other.user_id <> mine.user_id
            AND other.confirmation_status = 'confirmado'
           JOIN users u ON u.id = other.user_id AND u.role = 'PLAYER'
          WHERE mine.user_id = ?
          GROUP BY u.id, u.name
          ORDER BY last_played DESC
          LIMIT 6`,
        [cid, me],
      );
      return res.json({ players: recent.map(({ id, name }) => ({ id, name })), recent: true });
    }

    const [rows] = await db.execute(
      `SELECT u.id, u.name
         FROM users u
        WHERE u.role = 'PLAYER' AND u.id <> ? AND u.name LIKE ?
          AND ${CLUB_PLAYER_SQL}
        ORDER BY u.name
        LIMIT 10`,
      [me, `%${q.replace(/[%_]/g, "")}%`, cid, cid],
    );
    res.json({ players: rows, recent: false });
  } catch (error) {
    console.error("[searchPlayers] ERRO:", error.message);
    res.status(500).json({ error: "Erro interno no servidor." });
  }
};

// POST /training/add-player { group_id, user_id } — participante adiciona parceiro do clube.
// Desde 2026-12-02 o parceiro entra já confirmado (sem esperar resposta dele):
// só jogador do clube pode ser adicionado, então vale direto.
exports.addPlayer = async (req, res) => {
  try {
    const caller = req.user.id;
    const cid = clubId(req);
    const group_id = Number(req.body.group_id);
    const target = Number(req.body.user_id);
    if (!group_id || !target) return res.status(400).json({ message: "Dados incompletos." });
    if (target === caller) return res.status(400).json({ message: "Você já está no grupo." });

    const [[group]] = await db.execute(
      "SELECT id, status FROM training_groups WHERE id = ? AND club_id = ?",
      [group_id, cid],
    );
    if (!group) return res.status(404).json({ message: "Treino não encontrado." });
    if (group.status !== "aguardando")
      return res.status(403).json({ message: "Só dá para adicionar jogadores antes de começar a partida." });

    const [[callerRow]] = await db.execute(
      `SELECT 1 AS ok FROM training_participants
        WHERE group_id = ? AND user_id = ? AND confirmation_status <> 'recusado'`,
      [group_id, caller],
    );
    if (!callerRow) return res.status(403).json({ message: "Acesso negado." });

    const [[player]] = await db.execute(
      `SELECT u.id, u.name FROM users u
        WHERE u.id = ? AND u.role = 'PLAYER' AND ${CLUB_PLAYER_SQL}`,
      [target, cid, cid],
    );
    if (!player) return res.status(404).json({ message: "Jogador não encontrado neste clube." });

    const [[existing]] = await db.execute(
      "SELECT confirmation_status FROM training_participants WHERE group_id = ? AND user_id = ?",
      [group_id, target],
    );
    if (existing && existing.confirmation_status !== "recusado")
      return res.status(409).json({ message: `${player.name} já está no grupo.` });

    if (await userAlreadyInGroup(target, cid))
      return res.status(409).json({ message: `${player.name} já está em outro treino hoje.` });

    const [[{ cnt }]] = await db.execute(
      "SELECT COUNT(*) AS cnt FROM training_participants WHERE group_id = ? AND confirmation_status <> 'recusado'",
      [group_id],
    );
    if (cnt >= MAX_PLAYERS)
      return res.status(400).json({ message: `Grupo completo. Máximo de ${MAX_PLAYERS} jogadores.` });

    if (existing) {
      await db.execute(
        `UPDATE training_participants
            SET confirmation_status = 'confirmado', added_by = ?, responded_at = NULL,
                admin_resolved_by = NULL, admin_resolved_at = NULL
          WHERE group_id = ? AND user_id = ?`,
        [caller, group_id, target],
      );
    } else {
      await db.execute(
        `INSERT INTO training_participants (group_id, user_id, confirmation_status, added_by)
         VALUES (?, ?, 'confirmado', ?)`,
        [group_id, target, caller],
      );
    }

    socketService.emitToRoom(`training:${group_id}`, "training:player_joined", {
      group_id, user_id: target, user_name: player.name,
    });
    res.json({ ok: true, player: { id: player.id, name: player.name, confirmation_status: "confirmado" } });
  } catch (error) {
    console.error("[addPlayer] ERRO:", error.message);
    res.status(500).json({ error: "Erro interno no servidor." });
  }
};

// POST /training/remove-player { group_id, user_id } — tira um parceiro adicionado (antes de começar).
exports.removePlayer = async (req, res) => {
  try {
    const caller = req.user.id;
    const cid = clubId(req);
    const group_id = Number(req.body.group_id);
    const target = Number(req.body.user_id);

    const [[group]] = await db.execute(
      "SELECT status FROM training_groups WHERE id = ? AND club_id = ?",
      [group_id, cid],
    );
    if (!group) return res.status(404).json({ message: "Treino não encontrado." });
    if (group.status !== "aguardando")
      return res.status(403).json({ message: "A partida já começou." });

    const [[callerRow]] = await db.execute(
      `SELECT 1 AS ok FROM training_participants
        WHERE group_id = ? AND user_id = ? AND confirmation_status <> 'recusado'`,
      [group_id, caller],
    );
    if (!callerRow) return res.status(403).json({ message: "Acesso negado." });

    const [result] = await db.execute(
      `DELETE FROM training_participants
        WHERE group_id = ? AND user_id = ? AND added_by IS NOT NULL`,
      [group_id, target],
    );
    if (result.affectedRows === 0)
      return res.status(404).json({ message: "Só dá para remover parceiros que foram adicionados pelo nome." });

    socketService.emitToRoom(`training:${group_id}`, "training:player_left", { group_id, user_id: target });
    res.json({ ok: true });
  } catch (error) {
    console.error("[removePlayer] ERRO:", error.message);
    res.status(500).json({ error: "Erro interno no servidor." });
  }
};

// GET /training/confirmations/pending — partidas finalizadas esperando a MINHA confirmação.
exports.getMyPendingConfirmations = async (req, res) => {
  try {
    const me = req.user.id;
    const cid = clubId(req);

    const [groups] = await db.execute(
      `SELECT tg.id AS group_id, tg.group_name, tg.created_at,
              TIMESTAMPADD(HOUR, ${CONFIRM_HOURS}, tg.created_at) AS deadline,
              c.name AS course_name, adder.name AS added_by_name
         FROM training_participants tp
         JOIN training_groups tg ON tg.id = tp.group_id
         LEFT JOIN courses c ON c.id = tg.course_id
         LEFT JOIN users adder ON adder.id = tp.added_by
        WHERE tp.user_id = ? AND tg.club_id = ?
          AND tp.confirmation_status = 'pendente'
          AND tg.status = 'finalizado'
          AND NOW() <= TIMESTAMPADD(HOUR, ${CONFIRM_HOURS}, tg.created_at)
        ORDER BY tg.created_at DESC`,
      [me, cid],
    );

    const result = [];
    for (const g of groups) {
      const [holes] = await db.execute(
        `SELECT ts.hole_number, ts.strokes, COALESCE(h.par, ch.par, 4) AS par
           FROM training_scores ts
           JOIN training_groups tg ON tg.id = ts.group_id
           LEFT JOIN holes h         ON h.course_id = tg.course_id  AND h.hole_number = ts.hole_number
           LEFT JOIN course_holes ch ON ch.course_id = tg.course_id AND ch.hole_number = ts.hole_number
          WHERE ts.group_id = ? AND ts.user_id = ?
          ORDER BY ts.hole_number`,
        [g.group_id, me],
      );
      const [partners] = await db.execute(
        `SELECT u.name FROM training_participants tp JOIN users u ON u.id = tp.user_id
          WHERE tp.group_id = ? AND tp.user_id <> ? AND tp.confirmation_status <> 'recusado'
          ORDER BY tp.joined_at`,
        [g.group_id, me],
      );
      const total = holes.reduce((a, h) => a + Number(h.strokes), 0);
      const par = holes.reduce((a, h) => a + Number(h.par), 0);
      result.push({
        ...g,
        total_strokes: total,
        score_to_par: total - par,
        holes_played: holes.length,
        holes,
        partners: partners.map((p) => p.name),
      });
    }
    res.json(result);
  } catch (error) {
    console.error("[getMyPendingConfirmations] ERRO:", error.message);
    res.status(500).json({ error: "Erro interno no servidor." });
  }
};

// POST /training/confirmations/respond { group_id, decision: 'confirmar' | 'recusar' }
// Só o próprio jogador, só enquanto pendente e dentro do prazo.
exports.respondConfirmation = async (req, res) => {
  try {
    const me = req.user.id;
    const cid = clubId(req);
    const group_id = Number(req.body.group_id);
    const decision = req.body.decision;
    if (!group_id || !["confirmar", "recusar"].includes(decision))
      return res.status(400).json({ message: "Resposta inválida." });

    const newStatus = decision === "confirmar" ? "confirmado" : "recusado";
    const [result] = await db.execute(
      `UPDATE training_participants tp
         JOIN training_groups tg ON tg.id = tp.group_id
          SET tp.confirmation_status = ?, tp.responded_at = NOW()
        WHERE tp.group_id = ? AND tp.user_id = ? AND tg.club_id = ?
          AND tp.confirmation_status = 'pendente'
          AND tg.status = 'finalizado'
          AND NOW() <= TIMESTAMPADD(HOUR, ${CONFIRM_HOURS}, tg.created_at)`,
      [newStatus, group_id, me, cid],
    );
    if (result.affectedRows === 0)
      return res.status(409).json({ message: "Esta partida já foi respondida ou o prazo de 48h acabou." });

    socketService.emitToRoom(rankingRoom(clubId(req)), "training:ranking_updated", { group_id });
    res.json({ ok: true, confirmation_status: newStatus });
  } catch (error) {
    console.error("[respondConfirmation] ERRO:", error.message);
    res.status(500).json({ error: "Erro interno no servidor." });
  }
};

exports.CONFIRM_HOURS = CONFIRM_HOURS;
