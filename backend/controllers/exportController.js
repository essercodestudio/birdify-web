// backend/controllers/exportController.js
const db = require("../db");
const ExcelJS = require("exceljs");
const { parseCategory, inCategory } = require("../utils/customCategory");
const { formatDuplaFromPlayers } = require("../utils/duplaName");

exports.exportTournamentToExcel = async (req, res) => {
  const { tournamentId } = req.params;

  try {
    // 1. Busca os Dados Básicos (COM VERIFICAÇÃO DE CLUB_ID)
    const [tournamentRows] = await db.execute(
      "SELECT * FROM tournaments WHERE id = ? AND club_id = ?",
      [tournamentId, req.club.id],
    );

    if (tournamentRows.length === 0) {
      return res
        .status(404)
        .json({ error: "Torneio não encontrado ou acesso negado." });
    }

    const tournament = tournamentRows[0];

    // Onda B · Commit 3.7: doubles bifurca aqui pra um export separado com
    // 1 linha por DUPLA (nomes dos 2 jogadores) e 4 categorias curtas
    // (Livre / Masculina / Feminina / Mista). Individual segue lógica original.
    if ((tournament.modality || 'individual') === 'doubles') {
      return await exportDoublesTournament(req, res, tournament);
    }

    const [categories] = await db.execute(
      "SELECT name FROM tournament_categories WHERE tournament_id = ?",
      [tournamentId],
    );

    console.log(
      "🔍 [ESPIÃO EXCEL] ID DO CAMPO (course_id):",
      tournament.course_id,
    );

    // 2. BUSCA DUPLA DE BURACOS (Tenta em 'holes' e se falhar tenta em 'course_holes')
    let holes = [];
    if (tournament.course_id) {
      try {
        const [holesRows] = await db.execute(
          "SELECT * FROM holes WHERE course_id = ?",
          [tournament.course_id],
        );
        holes = holesRows;
      } catch (err) {
        console.log("A tabela não se chama 'holes'...");
      }

      // Se não achou na primeira, tenta na segunda
      if (holes.length === 0) {
        try {
          const [courseHolesRows] = await db.execute(
            "SELECT * FROM course_holes WHERE course_id = ?",
            [tournament.course_id],
          );
          holes = courseHolesRows;
        } catch (err) {
          console.log("Tabela 'course_holes' também não encontrada");
        }
      }
    }
    
    console.log("🔍 [ESPIÃO EXCEL] BURACOS ENCONTRADOS:", holes.length);
    if (holes.length > 0) {
      console.log("⛳ [RAIO-X] DADOS DO BURACO 1:", holes[0]);
    }

    // 3. Busca os Jogadores e os seus Handicaps
    const playersQuery = `
            SELECT gp.user_id, u.name, u.gender, gp.handicap 
            FROM group_players gp
            JOIN users u ON gp.user_id = u.id
            JOIN tournament_groups tg ON gp.group_id = tg.id
            WHERE tg.tournament_id = ?
        `;
    const [playersData] = await db.execute(playersQuery, [tournamentId]);

    // 4. Busca os Scores
    const [scoresData] = await db.execute(
      "SELECT user_id, hole_number, strokes FROM scores WHERE tournament_id = ?",
      [tournamentId],
    );

    // 5. Monta o Objeto de cada Jogador
    const players = playersData.map((p) => {
      const playerScores = scoresData.filter((s) => s.user_id === p.user_id);
      let scoresArray = Array(19).fill(0);
      let gross = 0;

      playerScores.forEach((s) => {
        scoresArray[s.hole_number] = s.strokes;
        gross += s.strokes;
      });

      const hc = parseFloat(p.handicap || 0);
      return {
        ...p,
        handicap: hc,
        scores: scoresArray,
        gross: gross,
        net: gross - hc,
        gender: p.gender || "M",
      };
    });

    // 6. LÓGICA DE DESEMPATE USGA
    const getTiebreakerVal = (p, holesList, isNet, fraction) => {
      let sum = 0;
      holesList.forEach((h) => (sum += p.scores[h]));
      return sum - (isNet ? p.handicap * fraction : 0);
    };

    const tiebreakerRules = [
      {
        name: "Últimos 9",
        holes: [10, 11, 12, 13, 14, 15, 16, 17, 18],
        frac: 1 / 2,
      },
      { name: "Últimos 6", holes: [13, 14, 15, 16, 17, 18], frac: 1 / 3 },
      { name: "Últimos 3", holes: [16, 17, 18], frac: 1 / 6 },
      { name: "Último 1", holes: [18], frac: 1 / 18 },
      { name: "Primeiros 9", holes: [1, 2, 3, 4, 5, 6, 7, 8, 9], frac: 1 / 2 },
    ];

    const sortPlayers = (list, isNet) => {
      list.sort((a, b) => {
        let scoreA = isNet ? a.net : a.gross;
        let scoreB = isNet ? b.net : b.gross;
        if (scoreA !== scoreB) return scoreA - scoreB;

        for (let rule of tiebreakerRules) {
          let vA = getTiebreakerVal(a, rule.holes, isNet, rule.frac);
          let vB = getTiebreakerVal(b, rule.holes, isNet, rule.frac);
          if (vA !== vB) return vA - vB;
        }
        return 0;
      });

      for (let i = 1; i < list.length; i++) {
        let p1 = list[i - 1],
          p2 = list[i];
        let s1 = isNet ? p1.net : p1.gross;
        let s2 = isNet ? p2.net : p2.gross;

        if (s1 === s2) {
          for (let rule of tiebreakerRules) {
            let v1 = getTiebreakerVal(p1, rule.holes, isNet, rule.frac);
            let v2 = getTiebreakerVal(p2, rule.holes, isNet, rule.frac);
            if (v1 !== v2) {
              p1.tieReason = `Desempate: ${rule.name}`;
              p2.tieReason = `Desempate: ${rule.name}`;
              break;
            }
          }
        }
      }
      return list;
    };

    // 7. Inicia o ExcelJS
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "Golf Score App";

    const allCategories = [
      "Absoluto Gross",
      "Absoluto Net",
      ...categories.map((c) => c.name),
    ];

    allCategories.forEach((tabName) => {
      let filtered = [...players];
      // Categoria com faixa no nome (padrão ou criada no torneio): regra única.
      const parsedCat = parseCategory(tabName);
      let isNet = parsedCat ? parsedCat.net : (tabName.includes("Net") || tabName.match(/M[1-4]|F[1-3]/));
      const catNames = categories.map((c) => c.name);

      filtered = filtered.filter((p) => {
        const hc = p.handicap;
        const sexo = p.gender;
        if (parsedCat) return inCategory(p, parsedCat, catNames);

        if (tabName === "Absoluto Gross" || tabName === "Absoluto Net")
          return true;
        if (sexo === "M" || sexo === "Masculino") {
          if (tabName.includes("Feminino")) return false;
          if (tabName.includes("Livre") || tabName.includes("M0")) return true;
          if (tabName.includes("M1") && hc >= 0 && hc <= 8.5) return true;
          if (tabName.includes("M2") && hc >= 8.6 && hc <= 14.0) return true;
          if (tabName.includes("M3") && hc >= 14.1 && hc <= 22.1) return true;
          if (tabName.includes("M4") && hc >= 22.2 && hc <= 36.4) return true;
        }
        if (sexo === "F" || sexo === "Feminino") {
          if (tabName.includes("Masculino")) return false;
          if (tabName.includes("Livre") || tabName.includes("F0")) return true;
          if (tabName.includes("F1") && hc >= 0 && hc <= 16.1) return true;
          if (tabName.includes("F2") && hc >= 16.1 && hc <= 23.7) return true;
          if (tabName.includes("F3") && hc >= 23.8 && hc <= 36.4) return true;
        }
        if (tabName.includes("Sênior") || tabName.includes("Duplas"))
          return true;
        return false;
      });

      if (filtered.length === 0) return;

      filtered = sortPlayers(filtered, isNet);

      const sheet = workbook.addWorksheet(tabName.substring(0, 31));

      sheet.columns = [
        { header: "Pos.", width: 6 },
        { header: "Nome", width: 30 },
        { header: "HDC", width: 8 },
        { header: "B1", width: 5 },
        { header: "B2", width: 5 },
        { header: "B3", width: 5 },
        { header: "B4", width: 5 },
        { header: "B5", width: 5 },
        { header: "B6", width: 5 },
        { header: "B7", width: 5 },
        { header: "B8", width: 5 },
        { header: "B9", width: 5 },
        { header: "1ª Volta", width: 10 },
        { header: "B10", width: 5 },
        { header: "B11", width: 5 },
        { header: "B12", width: 5 },
        { header: "B13", width: 5 },
        { header: "B14", width: 5 },
        { header: "B15", width: 5 },
        { header: "B16", width: 5 },
        { header: "B17", width: 5 },
        { header: "B18", width: 5 },
        { header: "2ª Volta", width: 10 },
        { header: "GROSS", width: 10 },
        { header: "NET", width: 10 },
        { header: "Desempate Aplicado", width: 25 },
      ];

      sheet.getRow(1).font = { bold: true };
      sheet.getRow(1).alignment = { horizontal: "center" };

      // LINHA 2: A MÁGICA DO PAR
      let parOut = 0,
        parIn = 0;
      let parArray = Array(19).fill(0);

      if (holes && holes.length > 0) {
        holes.forEach((h) => {
          let hNum = Number(h.hole_number || h.hole || h.numero);
          let hPar = Number(h.par || h.par_value || 4);

          if (hNum >= 1 && hNum <= 18) {
            parArray[hNum] = hPar;
            if (hNum <= 9) parOut += hPar;
            else parIn += hPar;
          }
        });
      }

      // O PLANO B CONTINUA AQUI CASO A LISTA SEJA ZERO
      if (parOut === 0 && parIn === 0) {
        for (let i = 1; i <= 18; i++) parArray[i] = 4;
        parOut = 36;
        parIn = 36;
      }

      const parRow = sheet.addRow([
        "",
        "PAR DO CAMPO",
        "",
        parArray[1],
        parArray[2],
        parArray[3],
        parArray[4],
        parArray[5],
        parArray[6],
        parArray[7],
        parArray[8],
        parArray[9],
        parOut,
        parArray[10],
        parArray[11],
        parArray[12],
        parArray[13],
        parArray[14],
        parArray[15],
        parArray[16],
        parArray[17],
        parArray[18],
        parIn,
        parOut + parIn,
        parOut + parIn,
        "",
      ]);

      parRow.font = { bold: true, color: { argb: "FF000000" } };
      parRow.alignment = { horizontal: "center" };
      parRow.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFDDDDDD" },
      };

      filtered.forEach((p, index) => {
        let outSum = 0,
          inSum = 0;
        for (let i = 1; i <= 9; i++) outSum += p.scores[i];
        for (let i = 10; i <= 18; i++) inSum += p.scores[i];

        sheet.addRow([
          index + 1,
          p.name,
          p.handicap,
          p.scores[1] || "-",
          p.scores[2] || "-",
          p.scores[3] || "-",
          p.scores[4] || "-",
          p.scores[5] || "-",
          p.scores[6] || "-",
          p.scores[7] || "-",
          p.scores[8] || "-",
          p.scores[9] || "-",
          outSum,
          p.scores[10] || "-",
          p.scores[11] || "-",
          p.scores[12] || "-",
          p.scores[13] || "-",
          p.scores[14] || "-",
          p.scores[15] || "-",
          p.scores[16] || "-",
          p.scores[17] || "-",
          p.scores[18] || "-",
          inSum,
          p.gross,
          p.net,
          p.tieReason || "",
        ]).alignment = { horizontal: "center" };
      });
    });

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="Torneio_${tournament.name || "export"}.xlsx"`,
    );

    await workbook.xlsx.write(res);
    res.end();
  } catch (error) {
    console.error("Erro ao gerar Excel:", error);
    res.status(500).json({ error: "Erro ao gerar Excel." });
  }
};

// Onda B · Commit 3.7: export dedicado pra torneios doubles. Estrutura:
//   - Linhas: 1 por dupla (nomes dos 2 jogadores + score buraco a buraco)
//   - Categorias (abas): Absoluto Gross, Livre (todas), Masculina, Feminina, Mista
//   - Sem NET separado (handicap da dupla vem de group_duplas.handicap ou
//     tournament_duplas.handicap; NET = GROSS - HDC)
//   - Sem desempate USGA (versao MVP; adicionar depois se admin pedir)
async function exportDoublesTournament(req, res, tournament) {
  const tournamentId = tournament.id;
  let holes = [];
  if (tournament.course_id) {
    const [h] = await db.execute("SELECT * FROM holes WHERE course_id = ?", [tournament.course_id]);
    holes = h;
    if (!holes.length) {
      const [ch] = await db.execute("SELECT * FROM course_holes WHERE course_id = ?", [tournament.course_id]);
      holes = ch;
    }
  }
  const parArray = Array(19).fill(4);
  let parOut = 0, parIn = 0;
  for (const h of holes) {
    const n = Number(h.hole_number || h.hole || h.numero);
    const p = Number(h.par || h.par_value || 4);
    if (n >= 1 && n <= 18) {
      parArray[n] = p;
      if (n <= 9) parOut += p; else parIn += p;
    }
  }
  if (parOut === 0 && parIn === 0) { parOut = 36; parIn = 36; }

  // Onda B · Commit 3.16: em vez de players_names concatenado, carrega
  // players[] estruturado numa query separada e monta dupla_name computado
  // ("J. Silva / P. Santos") via util compartilhado. gender_concat continua
  // pra categorizacao.
  const [duplaRows] = await db.execute(
    `SELECT d.id AS dupla_id, d.dupla_name,
            COALESCE(MAX(gd.handicap), MAX(d.handicap), 0) AS handicap,
            (SELECT GROUP_CONCAT(u2.gender ORDER BY u2.name SEPARATOR '')
               FROM tournament_dupla_players tdp2
               JOIN users u2 ON u2.id = tdp2.user_id
              WHERE tdp2.dupla_id = d.id) AS gender_concat
       FROM tournament_duplas d
       LEFT JOIN group_duplas gd ON gd.dupla_id = d.id
      WHERE d.tournament_id = ?
      GROUP BY d.id, d.dupla_name`,
    [tournamentId]
  );

  const duplaIdsExp = duplaRows.map(d => d.dupla_id);
  const playersByDuplaExp = new Map();
  if (duplaIdsExp.length > 0) {
    const placeholdersExp = duplaIdsExp.map(() => '?').join(',');
    const [pRows] = await db.execute(
      `SELECT tdp.dupla_id, u.name
         FROM tournament_dupla_players tdp
         JOIN users u ON u.id = tdp.user_id
        WHERE tdp.dupla_id IN (${placeholdersExp})
        ORDER BY u.name`,
      duplaIdsExp
    );
    for (const p of pRows) {
      if (!playersByDuplaExp.has(p.dupla_id)) playersByDuplaExp.set(p.dupla_id, []);
      playersByDuplaExp.get(p.dupla_id).push({ name: p.name });
    }
  }

  const [scoresRows] = await db.execute(
    "SELECT dupla_id, hole_number, strokes FROM scores WHERE tournament_id = ? AND dupla_id IS NOT NULL",
    [tournamentId]
  );

  const duplas = duplaRows.map(d => {
    const scores = Array(19).fill(0);
    let gross = 0;
    for (const s of scoresRows) {
      if (s.dupla_id === d.dupla_id) {
        scores[s.hole_number] = Number(s.strokes) || 0;
        gross += Number(s.strokes) || 0;
      }
    }
    const hc = parseFloat(d.handicap || 0);
    const g = String(d.gender_concat || '').toUpperCase();
    let category = 'Livre';
    if (g === 'MM') category = 'Masculina';
    else if (g === 'FF') category = 'Feminina';
    else if (g === 'MF' || g === 'FM') category = 'Mista';
    const players = playersByDuplaExp.get(d.dupla_id) || [];
    const shortName = formatDuplaFromPlayers(players) || d.dupla_name;
    const playersNamesFull = players.map(p => p.name).join(' & ');
    return {
      dupla_id: d.dupla_id,
      dupla_name: shortName,
      players_names: playersNamesFull,
      handicap: hc,
      scores, gross, net: gross - hc,
      category,
    };
  });

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Birdify';

  const tabs = ['Absoluto Gross', 'Livre', 'Masculina', 'Feminina', 'Mista'];
  const columns = [
    { header: 'Pos.', width: 6 },
    { header: 'Dupla', width: 30 },
    { header: 'Jogadores', width: 40 },
    { header: 'HDC', width: 8 },
    ...Array.from({ length: 9 }, (_, i) => ({ header: `B${i + 1}`, width: 5 })),
    { header: '1ª Volta', width: 10 },
    ...Array.from({ length: 9 }, (_, i) => ({ header: `B${i + 10}`, width: 5 })),
    { header: '2ª Volta', width: 10 },
    { header: 'GROSS', width: 10 },
    { header: 'NET', width: 10 },
  ];

  for (const tabName of tabs) {
    let filtered;
    if (tabName === 'Absoluto Gross' || tabName === 'Livre') {
      filtered = [...duplas];
    } else {
      filtered = duplas.filter(d => d.category === tabName);
    }
    if (filtered.length === 0) continue;
    filtered.sort((a, b) => a.gross - b.gross);

    const sheet = workbook.addWorksheet(tabName.substring(0, 31));
    sheet.columns = columns;
    sheet.getRow(1).font = { bold: true };
    sheet.getRow(1).alignment = { horizontal: 'center' };

    const parCells = [
      '', 'PAR DO CAMPO', '', '',
      parArray[1], parArray[2], parArray[3], parArray[4], parArray[5],
      parArray[6], parArray[7], parArray[8], parArray[9], parOut,
      parArray[10], parArray[11], parArray[12], parArray[13], parArray[14],
      parArray[15], parArray[16], parArray[17], parArray[18], parIn,
      parOut + parIn, parOut + parIn,
    ];
    const parRow = sheet.addRow(parCells);
    parRow.font = { bold: true };
    parRow.alignment = { horizontal: 'center' };
    parRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDDDDDD' } };

    filtered.forEach((d, idx) => {
      let outSum = 0, inSum = 0;
      for (let i = 1; i <= 9; i++) outSum += d.scores[i];
      for (let i = 10; i <= 18; i++) inSum += d.scores[i];
      const row = sheet.addRow([
        idx + 1, d.dupla_name, d.players_names, d.handicap,
        d.scores[1] || '-', d.scores[2] || '-', d.scores[3] || '-',
        d.scores[4] || '-', d.scores[5] || '-', d.scores[6] || '-',
        d.scores[7] || '-', d.scores[8] || '-', d.scores[9] || '-', outSum,
        d.scores[10] || '-', d.scores[11] || '-', d.scores[12] || '-',
        d.scores[13] || '-', d.scores[14] || '-', d.scores[15] || '-',
        d.scores[16] || '-', d.scores[17] || '-', d.scores[18] || '-', inSum,
        d.gross, d.net,
      ]);
      row.alignment = { horizontal: 'center' };
    });
  }

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="Torneio_Duplas_${tournament.name || 'export'}.xlsx"`);
  await workbook.xlsx.write(res);
  res.end();
}
