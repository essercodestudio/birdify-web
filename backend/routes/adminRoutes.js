// backend/routes/adminRoutes.js
const express = require("express");
const router = express.Router();
const adminController = require("../controllers/adminController");
const scoreEditor = require("../controllers/adminScoreController");
const { requireAuth, requireAdmin } = require("../middlewares/authMiddleware");

// Preflight — responde "sou admin do clube atual?" sem 403 (usado pelo
// AdminRoute do frontend pra decidir se renderiza tela admin). Único
// endpoint sob /api/admin/ sem requireAdmin.
router.get("/me", requireAuth, adminController.getMe);

router.get("/dashboard", requireAdmin, adminController.getDashboardKPIs);
router.get("/club", requireAdmin, adminController.getClub);
router.put("/club", requireAdmin, adminController.updateClub);
router.get("/onboarding", requireAdmin, adminController.getOnboardingChecklist);

// Item 2 (2026-08-28): Dashboard admin com abas Torneios | Treinos.
// Lista completa de treinos do clube (últimos 200 por created_at DESC) com
// metadados que o /admin/scores/trainings não expõe.
router.get("/trainings", requireAdmin, adminController.listTrainings);

// Item 1+2 (2026-08-28 tarde): tela AdminTrainings dedicada agrupa por DIA.
// Endpoint agregado — 1 linha por DATE(created_at) com contagens/status.
router.get("/trainings/by-date", requireAdmin, adminController.listTrainingsByDate);
// Configuração do treino do dia (2026-12-15): pedir handicap + categorias do ranking.
router.get("/training-settings", requireAdmin, adminController.getTrainingSettings);
router.put("/training-settings", requireAdmin, adminController.updateTrainingSettings);
// Treino com confirmação (Onda 3): alertas (recusou / prazo vencido) e decisão do admin.
router.get("/trainings/confirmations", requireAdmin, adminController.getTrainingConfirmations);
router.post("/trainings/confirmations/resolve", requireAdmin, adminController.resolveTrainingConfirmation);
router.get("/trainings/confirmations/history", requireAdmin, adminController.getTrainingConfirmationHistory);

// Item 2c (Task #7): Excel com todos os treinos daquele dia (1 sheet, jogadores
// x buracos, agrupados por training_group).
router.get("/trainings/:date/export", requireAdmin, adminController.exportTrainingsByDate);

// Ajuste manual de scores (torneio e treino)
router.get("/scores/tournaments",                      requireAdmin, scoreEditor.listTournaments);
router.get("/scores/tournament/:tournamentId",         requireAdmin, scoreEditor.getTournamentMatrix);
router.put("/scores/tournament",                       requireAdmin, scoreEditor.upsertTournamentScore);
router.get("/scores/trainings",                        requireAdmin, scoreEditor.listTrainings);
router.get("/scores/training/:groupId",                requireAdmin, scoreEditor.getTrainingMatrix);
router.put("/scores/training",                         requireAdmin, scoreEditor.upsertTrainingScore);
router.get("/scores/audit",                            requireAdmin, scoreEditor.listAudit);

module.exports = router;
