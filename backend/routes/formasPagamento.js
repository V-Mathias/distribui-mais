const express = require('express');
const router = express.Router();
const { isAdmin } = require('../middleware/auth');

// Formas de pagamento fixas do sistema (sem integração Bling)
const FORMAS_PAGAMENTO = [
  { id: 'a_vista',             descricao: 'PIX (5% desconto)' },
  { id: 'antecipado_7',        descricao: 'Boleto 7 dias (3% desconto)' },
  { id: 'antecipado_14',       descricao: 'Boleto 14 dias (2% desconto)' },
  { id: 'prazo_21',            descricao: 'Boleto 21 dias' },
  { id: 'prazo_28',            descricao: 'Boleto 28 dias' },
  { id: 'condicoes_especiais', descricao: 'Condições especiais' }
];

router.get('/bling', isAdmin, (req, res) => {
  res.json(FORMAS_PAGAMENTO);
});

module.exports = router;
