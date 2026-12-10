const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const { requireAuth } = require('../middlewares/authMiddleware');

router.post('/register', authController.register);
router.post('/login', authController.login);

// Novas rotas para recuperação de senha
router.post('/forgot-password', authController.forgotPassword);
router.post('/reset-password', authController.resetPassword);

// Encerra a sessão em todos os aparelhos (revogação por token_version).
router.post('/logout-all', requireAuth, authController.logoutAll);

module.exports = router;