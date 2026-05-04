const express = require('express');
const router = express.Router();
const categoriasController = require('../controllers/categoriasController');
const { isAdmin, isAutenticado } = require('../middleware/auth');

// GET /api/categorias — lista categorias (clientes e admin)
router.get('/', isAutenticado, categoriasController.listar);

// GET /api/categorias/sincronizar — importa do Bling (admin)
router.get('/sincronizar', isAdmin, categoriasController.sincronizar);

module.exports = router;
