// Rotas de clientes
const express = require('express');
const router = express.Router();
const clientesController = require('../controllers/clientesController');
const { isAdmin, isAutenticado } = require('../middleware/auth');

// GET /api/clientes/endereco-bling — endereço do cliente logado no Bling (clientes e admin)
router.get('/endereco-bling', isAutenticado, clientesController.buscarEnderecoBling);

// Todas as demais rotas de clientes são exclusivas de admin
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

// GET /api/clientes/importar/status — status da importação de clientes
router.get('/importar/status', clientesController.statusImportacaoClientes);

// POST /api/clientes/importar-enderecos — importa endereços do Bling em background
router.post('/importar-enderecos', clientesController.importarEnderecos);

// GET /api/clientes/importar-enderecos/status — status da importação de endereços
router.get('/importar-enderecos/status', clientesController.statusImportacaoEnderecos);

// PUT /api/clientes/:id — atualiza cliente
router.put('/:id', clientesController.atualizar);

// PATCH /api/clientes/:id/status — ativa ou desativa cliente
router.patch('/:id/status', clientesController.alternarStatus);

// POST /api/clientes/:id/senha — gera nova senha temporária
router.post('/:id/senha', clientesController.gerarNovaSenha);

module.exports = router;
