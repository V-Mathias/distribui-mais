// Rotas de autenticação
const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const { isAutenticado } = require('../middleware/auth');

// POST /api/auth/login — login de cliente
router.post('/login', authController.loginCliente);

// POST /api/auth/admin/login — login de administrador
router.post('/admin/login', authController.loginAdmin);

// POST /api/auth/definir-senha — define senha no primeiro acesso
router.post('/definir-senha', authController.definirNovaSenha);

// GET /api/auth/perfil — retorna dados do usuário autenticado
router.get('/perfil', isAutenticado, authController.perfil);

module.exports = router;
