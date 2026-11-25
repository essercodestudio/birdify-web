const db = require("../db");

const clubId = (req) => req.club?.id || 1;

const VALID_PERIODS = ["last20", "month", "season", "all"];

const periodLabel = (p) => {
  switch (p) {
    case "month":  return "Este mês";
    case "season": return "Esta temporada";
    case "all":    return "Todas as rodadas";
    default:       return "Últimas 20 rodadas";
  }
};

// Monta a query que devolve as rodadas (id + tipo) que serão analisadas
// dentro do período. Une training_groups (finalizados) + tournaments (concluidos).
function buildRoundsQuery(period, userId, cid) {
  const unionSQL = `
    SELECT tg.id AS round_id, 'training' AS round_kind, tg.created_at AS played_at
      FROM training_groups tg
      JOIN training_participants tp ON tp.group_id = tg.id AND tp.user_id = ?
                                    AND tp.confirmation_status = 'confirmado'
     WHERE tg.status = 'finalizado' AND tg.club_id = ?
    UNION ALL
    SELECT t.id AS round_id, 'tournament' AS round_kind, t.start_date AS played_at
      FROM tournaments t
      JOIN inscriptions i ON i.tournament_id = t.id AND i.user_id = ?
     WHERE t.status = 'concluido' AND t.club_id = ?
       AND t.modality = 'individual'
  `;
  const params = [userId, cid, userId, cid];

  switch (period) {
    case "month":
      return {
        sql: `SELECT * FROM (${unionSQL}) rounds
              WHERE played_at >= DATE_FORMAT(NOW(), '%Y-%m-01')
              ORDER BY played_at DESC`,
        params,
      };
    case "season":
      return {
        sql: `SELECT * FROM (${unionSQL}) rounds
              WHERE YEAR(played_at) = YEAR(NOW())
              ORDER BY played_at DESC`,
        params,
      };
    case "all":
      return {
        sql: `SELECT * FROM (${unionSQL}) rounds ORDER BY played_at DESC`,
        params,
      };
    case "last20":
    default:
      // LIMIT literal — mysql2 prepared statements não aceitam LIMIT parametrizado
      // em algumas versões; como o valor é fixo, embutir é seguro.
      return {
        sql: `SELECT * FROM (${unionSQL}) rounds ORDER BY played_at DESC LIMIT 20`,
        params,
      };
  }
}

async function fetchHolesForRounds(userId, trainingIds, tournamentIds) {
  const holes = [];

  if (trainingIds.length > 0) {
    const placeholders = trainingIds.map(() => "?").join(",");
    const [rows] = await db.execute(
      `SELECT tg.course_id, c.name AS course_name, ts.hole_number, ts.strokes,
              COALESCE(h.par, ch.par, 4) AS par,
              'training' AS kind, CONCAT('t-', ts.group_id) AS round_key, tg.created_at AS played_at
         FROM training_scores ts
         JOIN training_groups tg ON tg.id = ts.group_id
         LEFT JOIN courses      c  ON c.id = tg.course_id
         LEFT JOIN holes        h  ON h.course_id = tg.course_id AND h.hole_number = ts.hole_number
         LEFT JOIN course_holes ch ON ch.course_id = tg.course_id AND ch.hole_number = ts.hole_number
        WHERE ts.user_id = ? AND ts.group_id IN (${placeholders})`,
      [userId, ...trainingIds]
    );
    holes.push(...rows);
  }

  if (tournamentIds.length > 0) {
    const placeholders = tournamentIds.map(() => "?").join(",");
    const [rows] = await db.execute(
      `SELECT t.course_id, c.name AS course_name, s.hole_number, s.strokes,
              COALESCE(h.par, ch.par, 4) AS par,
              'tournament' AS kind, CONCAT('T-', s.tournament_id, '-', s.round_number) AS round_key,
              t.start_date AS played_at
         FROM scores s
         JOIN tournaments   t  ON t.id = s.tournament_id
         LEFT JOIN courses      c  ON c.id = t.course_id
         LEFT JOIN holes        h  ON h.course_id = t.course_id AND h.hole_number = s.hole_number
         LEFT JOIN course_holes ch ON ch.course_id = t.course_id AND ch.hole_number = s.hole_number
        WHERE s.user_id = ? AND s.tournament_id IN (${placeholders})`,
      [userId, ...tournamentIds]
    );
    holes.push(...rows);
  }

  return holes;
}

function aggregateByPar(holes) {
  const buckets = { 3: [], 4: [], 5: [] };
  for (const h of holes) {
    const par = Number(h.par);
    if (buckets[par]) buckets[par].push(Number(h.strokes) - par);
  }
  return [3, 4, 5].map((par) => {
    const diffs = buckets[par];
    const avg = diffs.length ? diffs.reduce((a, b) => a + b, 0) / diffs.length : 0;
    return {
      par,
      avg_diff: Number(avg.toFixed(2)),
      holes_count: diffs.length,
    };
  });
}

// Ranking dos 3 buracos com pior média de (strokes - par), exigindo mínimo
// de 3 rodadas naquele buraco específico pra evitar outlier de 1 jogo.
function aggregateHardestHoles(holes) {
  const map = new Map();
  for (const h of holes) {
    const key = `${h.course_id}::${h.hole_number}`;
    let bucket = map.get(key);
    if (!bucket) {
      bucket = {
        course_id: h.course_id,
        course_name: h.course_name || "Campo sem nome",
        hole_number: h.hole_number,
        par: Number(h.par),
        diffs: [],
      };
      map.set(key, bucket);
    }
    bucket.diffs.push(Number(h.strokes) - Number(h.par));
  }

  return Array.from(map.values())
    .filter((x) => x.diffs.length >= 3)
    .map((x) => ({
      course_name: x.course_name,
      hole_number: x.hole_number,
      par: x.par,
      avg_diff: Number((x.diffs.reduce((a, b) => a + b, 0) / x.diffs.length).toFixed(2)),
      rounds: x.diffs.length,
    }))
    .sort((a, b) => b.avg_diff - a.avg_diff)
    .slice(0, 3);
}

function buildInsight(byPar) {
  const withData = byPar.filter((x) => x.holes_count > 0);
  if (withData.length === 0) return null;

  const sorted = [...withData].sort((a, b) => b.avg_diff - a.avg_diff);
  const worst = sorted[0];

  if (worst.avg_diff <= 0) {
    return {
      type: "even_or_under",
      message: "Você está pareado com o par em todos os tipos. Continue assim.",
    };
  }

  const gap = sorted[1] ? worst.avg_diff - sorted[1].avg_diff : Infinity;
  if (gap >= 0.3) {
    const avgStrokes = worst.par + worst.avg_diff;
    return {
      type: "focused_par",
      message: `Seu maior ganho potencial está nos par ${worst.par}: em média +${worst.avg_diff.toFixed(1).replace(".", ",")} acima do par (jogando ${avgStrokes.toFixed(1).replace(".", ",")}).`,
    };
  }

  return {
    type: "balanced",
    message: "Seu jogo é equilibrado entre os tipos de buraco. O ganho vem dos buracos específicos abaixo.",
  };
}

// ─── Análise completa (Onda 4, 2026-11-24) ──────────────────────────────────
// Tudo calculado a partir dos buracos já filtrados (só rodadas confirmadas).
const r1 = (n) => (n == null ? null : Math.round(n * 10) / 10);
const avg = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);

function resultKind(strokes, par) {
  const s = Number(strokes);
  const d = s - Number(par);
  if (s === 1 || d <= -2) return "eagle_plus";
  if (d === -1) return "birdie";
  if (d === 0) return "par";
  if (d === 1) return "bogey";
  return "double_plus";
}

// Agrupa os buracos por rodada (treino = grupo; torneio = torneio + rodada).
function buildRounds(holes) {
  const map = new Map();
  for (const h of holes) {
    let r = map.get(h.round_key);
    if (!r) {
      r = { key: h.round_key, kind: h.kind, played_at: h.played_at, course_name: h.course_name || "Campo", holes: new Set(), gross: 0, par: 0 };
      map.set(h.round_key, r);
    }
    r.holes.add(Number(h.hole_number));
    r.gross += Number(h.strokes);
    r.par += Number(h.par);
  }
  return Array.from(map.values()).map((r) => ({
    kind: r.kind,
    played_at: r.played_at,
    course_name: r.course_name,
    holes_played: r.holes.size,
    gross: r.gross,
    to_par: r.gross - r.par,
    full: r.holes.size >= 18,
  }));
}

function buildSummary(rounds, holes) {
  const full = rounds.filter((r) => r.full);
  const best = full.slice().sort((a, b) => a.gross - b.gross || new Date(b.played_at) - new Date(a.played_at))[0] || null;
  const birdies = holes.filter((h) => resultKind(h.strokes, h.par) === "birdie").length;
  return {
    rounds: rounds.length,
    trainings: rounds.filter((r) => r.kind === "training").length,
    tournaments: rounds.filter((r) => r.kind === "tournament").length,
    full_rounds: full.length,
    avg_gross: r1(avg(full.map((r) => r.gross))),
    avg_to_par: r1(avg(full.map((r) => r.to_par))),
    best: best && { gross: best.gross, to_par: best.to_par, played_at: best.played_at, kind: best.kind, course_name: best.course_name },
    birdies,
    birdies_per_round: rounds.length ? r1(birdies / rounds.length) : 0,
  };
}

function buildDistribution(holes) {
  const counts = { eagle_plus: 0, birdie: 0, par: 0, bogey: 0, double_plus: 0 };
  for (const h of holes) counts[resultKind(h.strokes, h.par)] += 1;
  const total = holes.length;
  const pct = {};
  for (const k of Object.keys(counts)) pct[k] = total ? Math.round((counts[k] / total) * 100) : 0;
  return { total_holes: total, counts, pct };
}

// Rodadas completas (18 buracos) em ordem cronológica, últimas 12.
// trend_delta: média das 5 mais recentes menos a das 5 anteriores (negativo = melhorou).
function buildTrend(rounds) {
  const full = rounds.filter((r) => r.full).sort((a, b) => new Date(a.played_at) - new Date(b.played_at));
  const last = full.slice(-12).map((r) => ({ played_at: r.played_at, kind: r.kind, course_name: r.course_name, gross: r.gross, to_par: r.to_par }));
  let delta = null;
  if (full.length >= 10) {
    const recent = full.slice(-5).map((r) => r.to_par);
    const before = full.slice(-10, -5).map((r) => r.to_par);
    delta = r1(avg(recent) - avg(before));
  }
  return { rounds: last, delta_last5: delta };
}

// Saldo médio por volta (9 buracos) — ida (1-9) x volta (10-18).
function buildFrontBack(holes) {
  const front = holes.filter((h) => Number(h.hole_number) <= 9).map((h) => Number(h.strokes) - Number(h.par));
  const back = holes.filter((h) => Number(h.hole_number) >= 10).map((h) => Number(h.strokes) - Number(h.par));
  return {
    front: { per_nine: front.length ? r1(avg(front) * 9) : null, holes_count: front.length },
    back: { per_nine: back.length ? r1(avg(back) * 9) : null, holes_count: back.length },
  };
}

// Saldo médio por rodada completa, separado por treino e torneio.
function buildByKind(rounds) {
  const out = {};
  for (const kind of ["training", "tournament"]) {
    const full = rounds.filter((r) => r.full && r.kind === kind);
    out[kind] = { rounds: full.length, avg_to_par: r1(avg(full.map((r) => r.to_par))), avg_gross: r1(avg(full.map((r) => r.gross))) };
  }
  return out;
}

// Melhores buracos: menor média de (tacadas - par), mínimo 3 vezes jogado.
function aggregateBestHoles(holes, exclude) {
  const skip = new Set(exclude.map((h) => `${h.course_name}::${h.hole_number}`));
  const map = new Map();
  for (const h of holes) {
    const key = `${h.course_id}::${h.hole_number}`;
    let b = map.get(key);
    if (!b) { b = { course_name: h.course_name || "Campo sem nome", hole_number: h.hole_number, par: Number(h.par), diffs: [] }; map.set(key, b); }
    b.diffs.push(Number(h.strokes) - Number(h.par));
  }
  return Array.from(map.values())
    .filter((x) => x.diffs.length >= 3 && !skip.has(`${x.course_name}::${x.hole_number}`))
    .map((x) => ({ course_name: x.course_name, hole_number: x.hole_number, par: x.par, avg_diff: Number(avg(x.diffs).toFixed(2)), rounds: x.diffs.length }))
    .sort((a, b) => a.avg_diff - b.avg_diff)
    .slice(0, 3);
}

function emptyResponse(period) {
  return {
    period,
    period_label: periodLabel(period),
    rounds_analyzed: 0,
    min_rounds_notice: true,
    by_par: [
      { par: 3, avg_diff: 0, holes_count: 0 },
      { par: 4, avg_diff: 0, holes_count: 0 },
      { par: 5, avg_diff: 0, holes_count: 0 },
    ],
    hardest_holes: [],
    best_holes: [],
    insight: null,
    summary: { rounds: 0, trainings: 0, tournaments: 0, full_rounds: 0, avg_gross: null, avg_to_par: null, best: null, birdies: 0, birdies_per_round: 0 },
    distribution: { total_holes: 0, counts: { eagle_plus: 0, birdie: 0, par: 0, bogey: 0, double_plus: 0 }, pct: { eagle_plus: 0, birdie: 0, par: 0, bogey: 0, double_plus: 0 } },
    trend: { rounds: [], delta_last5: null },
    front_back: { front: { per_nine: null, holes_count: 0 }, back: { per_nine: null, holes_count: 0 } },
    by_kind: { training: { rounds: 0, avg_to_par: null, avg_gross: null }, tournament: { rounds: 0, avg_to_par: null, avg_gross: null } },
  };
}

exports.getMyPerformance = async (req, res) => {
  try {
    const userId = req.user.id;
    const cid = clubId(req);
    const period = VALID_PERIODS.includes(req.query.period) ? req.query.period : "last20";

    const { sql, params } = buildRoundsQuery(period, userId, cid);
    const [rounds] = await db.execute(sql, params);

    if (rounds.length === 0) {
      return res.json(emptyResponse(period));
    }

    const trainingIds = rounds.filter((r) => r.round_kind === "training").map((r) => r.round_id);
    const tournamentIds = rounds.filter((r) => r.round_kind === "tournament").map((r) => r.round_id);

    const holes = await fetchHolesForRounds(userId, trainingIds, tournamentIds);

    const by_par = aggregateByPar(holes);
    const hardest_holes = aggregateHardestHoles(holes);
    const insight = buildInsight(by_par);
    const playedRounds = buildRounds(holes);

    // Aviso quando a base é pequena (< 10 rodadas) — front pode mostrar rodapé.
    res.json({
      period,
      period_label: periodLabel(period),
      rounds_analyzed: rounds.length,
      min_rounds_notice: rounds.length < 10,
      by_par,
      hardest_holes,
      best_holes: aggregateBestHoles(holes, hardest_holes),
      insight,
      summary: buildSummary(playedRounds, holes),
      distribution: buildDistribution(holes),
      trend: buildTrend(playedRounds),
      front_back: buildFrontBack(holes),
      by_kind: buildByKind(playedRounds),
    });
  } catch (err) {
    console.error("Erro ao gerar performance:", err);
    res.status(500).json({ error: "Erro interno no servidor." });
  }
};
