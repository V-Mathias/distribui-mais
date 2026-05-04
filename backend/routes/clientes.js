// Rotas de clientes (apenas admin)
const express = require('express');
const router = express.Router();
const clientesController = require('../controllers/clientesController');
const { isAdmin } = require('../middleware/auth');

// Todas as rotas de clientes são exclusivas de admin
router.use(isAdmin);

// GET /api/clientes — lista clientes com filtros
router.get('/', clientesController.listar);

// GET /api/clientes/bling/tipos — tipos de clientes disponíveis no Bling
router.get('/bling/tipos', clientesController.buscarTiposDoBling);

// GET /api/clientes/:id — busca cliente por ID
router.get('/:id', clientesController.buscarPorId);

// POST /api/clientes — cadastra cliente manualmente
router.post('/', clientesController.criar);

// POST /api/clientes/importar — importa clientes do Bling
router.post('/importar', clientesController.importarDoBling);

// PUT /api/clientes/:id — atualiza cliente
router.put('/:id', clientesController.atualizar);

// PATCH /api/clientes/:id/status — ativa ou desativa cliente
router.patch('/:id/status', clientesController.alternarStatus);

// POST /api/clientes/:id/senha — gera nova senha temporária
router.post('/:id/senha', clientesController.gerarNovaSenha);

module.exports = router;
