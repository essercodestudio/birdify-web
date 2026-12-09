// backend/routes/platformRoutes.js — Super Admin da plataforma (/api/platform)
const express = require("express");
const router = express.Router();
const { requirePlatformAdmin } = require("../middlewares/authMiddleware");
const c = require("../controllers/platformController");

router.use(requirePlatformAdmin);

router.get("/overview", c.getOverview);
router.get("/clubs", c.listClubs);
router.get("/players", c.listPlayers);
router.post("/clubs", c.createClub);
router.get("/clubs/:id", c.getClub);
router.put("/clubs/:id", c.updateClub);
router.post("/clubs/:id/block", c.blockClub);
router.post("/clubs/:id/unblock", c.unblockClub);
router.post("/clubs/:id/admins", c.addAdmin);
router.delete("/clubs/:id/admins/:userId", c.removeAdmin);
router.put("/clubs/:id/billing", c.updateBilling);
router.post("/clubs/:id/payments", c.addPayment);
router.delete("/clubs/:id/payments/:paymentId", c.deletePayment);

module.exports = router;
