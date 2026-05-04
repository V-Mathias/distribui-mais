// Rotas de pedidos
const express = require('express');
const router = express.Router();
const pedidosController = require('../controllers/pedidosController');
const { isAdmin, isAdminOrFuncionario, isCliente, isAutenticado } = require('../middleware/auth');

// GET /api/pedidos/dashboard — resumo para o admin
router.get('/dashboard', isAdmin, pedidosController.resumoDashboard);

// GET /api/pedidos — lista pedidos (admin/funcionário vê todos, cliente vê os seus)
router.get('/', isAutenticado, pedidosController.listar);

// GET /api/pedidos/:id — detalhe de um pedido
router.get('/:id', isAutenticado, pedidosController.buscarPorId);

// POST /api/pedidos — cria novo pedido (apenas clientes)
router.post('/', isCliente, pedidosController.criar);

// PATCH /api/pedidos/:id/status — atualiza status (admin ou funcionário)
router.patch('/:id/status', isAdminOrFuncionario, pedidosController.atualizarStatus);

module.exports = router;
