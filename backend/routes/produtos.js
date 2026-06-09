// Rotas de produtos
const express = require('express');
const multer = require('multer');
const path = require('path');
const router = express.Router();
const produtosController = require('../controllers/produtosController');
const { isAdmin, isAutenticado } = require('../middleware/auth');

// Configuração do multer para upload temporário
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, '/tmp');
  },
  filename: (req, file, cb) => {
    cb(null, `tmp_${Date.now()}${path.extname(file.originalname)}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: parseInt(process.env.UPLOAD_MAX_SIZE_MB || 5) * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const tiposPermitidos = /jpeg|jpg|png|webp/;
    const valido = tiposPermitidos.test(file.mimetype) && tiposPermitidos.test(path.extname(file.originalname).toLowerCase());
    if (valido) {
      cb(null, true);
    } else {
      cb(new Error('Apenas imagens JPG, PNG ou WebP são aceitas.'));
    }
  }
});

// GET /api/produtos — lista produtos (acessível por clientes e admin)
router.get('/', isAutenticado, produtosController.listar);

// GET /api/produtos/:id — busca produto específico
router.get('/:id', isAutenticado, produtosController.buscarPorId);

// PUT /api/produtos/:id — edita produto (apenas admin)
router.put('/:id', isAdmin, produtosController.atualizar);

// POST /api/produtos/sincronizar — inicia sync em background (apenas admin)
router.post('/sincronizar', isAdmin, produtosController.sincronizarDoBling);

// GET /api/produtos/sincronizar/status — consulta status da sync em andamento
router.get('/sincronizar/status', isAdmin, produtosController.statusSync);

// POST /api/produtos/sincronizar-imagens — baixa imagens em background (apenas admin)
router.post('/sincronizar-imagens', isAdmin, produtosController.sincronizarImagens);

// GET /api/produtos/sincronizar-imagens/status — consulta status da sync de imagens
router.get('/sincronizar-imagens/status', isAdmin, produtosController.statusSyncImagens);

// POST /api/produtos/:id/fotos — upload de foto (apenas admin)
router.post('/:id/fotos', isAdmin, upload.single('foto'), produtosController.uploadFoto);

// DELETE /api/produtos/:id/fotos/:fotoId — remove foto (apenas admin)
router.delete('/:id/fotos/:fotoId', isAdmin, produtosController.removerFoto);

// PATCH /api/produtos/bulk-status — ativa/desativa produtos em massa (apenas admin)
router.patch('/bulk-status', isAdmin, produtosController.bulkAtualizarStatus);

// PATCH /api/produtos/:id/fotos/ordem — reordena fotos (apenas admin)
router.patch('/:id/fotos/ordem', isAdmin, produtosController.reordenarFotos);

module.exports = router;
