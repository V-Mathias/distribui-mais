// Servidor principal do Distribui+ — 290 Digital
require('dotenv').config();

const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');

const app = express();
const PORTA = process.env.PORT || 3000;

// ============================================
// Middlewares globais
// ============================================
app.use(cors({
  origin: process.env.NODE_ENV === 'production'
    ? process.env.FRONTEND_URL || '*'
    : '*',
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// ============================================
// Arquivos estáticos
// ============================================

// Serve o frontend
const frontendPath = path.join(__dirname, '../frontend');
app.use(express.static(frontendPath));

// Serve as fotos de produtos enviadas pelo admin
const uploadDir = path.resolve(process.env.UPLOAD_PATH || './uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}
const uploadProdutosDir = path.join(uploadDir, 'produtos');
if (!fs.existsSync(uploadProdutosDir)) {
  fs.mkdirSync(uploadProdutosDir, { recursive: true });
}
app.use('/uploads', express.static(uploadDir));

// ============================================
// Rotas da API
// ============================================
app.use('/api/auth', require('./routes/auth'));
app.use('/api/clientes', require('./routes/clientes'));
app.use('/api/produtos', require('./routes/produtos'));
app.use('/api/categorias', require('./routes/categorias'));
app.use('/api/formas-pagamento', require('./routes/formasPagamento'));
app.use('/api/pedidos', require('./routes/pedidos'));

// Rota de verificação de saúde do servidor
app.get('/api/health', (req, res) => {
  res.json({
    status: 'online',
    app: process.env.APP_NOME || 'Distribui+',
    empresa: process.env.APP_EMPRESA || '290 Digital',
    versao: '1.0.0',
    timestamp: new Date().toISOString()
  });
});

// ============================================
// Fallback — todas as rotas não-API servem o frontend
// ============================================
app.get('*', (req, res) => {
  if (!req.path.startsWith('/api')) {
    res.sendFile(path.join(frontendPath, 'index.html'));
  } else {
    res.status(404).json({ mensagem: 'Endpoint não encontrado.' });
  }
});

// ============================================
// Handler de erros global
// ============================================
app.use((erro, req, res, next) => {
  console.error('Erro não tratado:', erro);

  if (erro.type === 'entity.too.large') {
    return res.status(413).json({ mensagem: 'Arquivo muito grande.' });
  }

  res.status(500).json({
    mensagem: process.env.NODE_ENV === 'production'
      ? 'Erro interno do servidor.'
      : erro.message
  });
});

// ============================================
// Inicia o servidor
// ============================================
app.listen(PORTA, () => {
  console.log(`\n🚀 Distribui+ rodando na porta ${PORTA}`);
  console.log(`   Ambiente: ${process.env.NODE_ENV || 'development'}`);
  console.log(`   Desenvolvido pela 290 Digital\n`);
});

module.exports = app;
