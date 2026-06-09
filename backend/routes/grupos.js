// Rotas de grupos de produtos
const express = require('express');
const router = express.Router();
const gruposController = require('../controllers/gruposController');
const { isAdmin, isAutenticado } = require('../middleware/auth');

// Rotas acessíveis para qualquer usuário autenticado (clientes e admin)
router.get('/catalogo', isAutenticado, gruposController.listarCatalogo);
router.get('/:id',      isAutenticado, gruposController.buscarPorId);

// Rotas exclusivas de admin
router.use(isAdmin);

router.get('/',         gruposController.listar);
router.post('/',        gruposController.criar);
router.put('/:id',      gruposController.atualizar);
router.delete('/:id',   gruposController.excluir);

module.exports = router;
