// Controller de Autenticação — login, troca de senha, etc.
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../database');
const clienteModel = require('../models/clienteModel');

// Formas de pagamento disponíveis e seus descontos
const FORMAS_PAGAMENTO = {
  'a_vista':             { label: 'PIX',              desconto: 5 },
  'antecipado_7':        { label: 'Boleto 7 dias',    desconto: 3 },
  'antecipado_14':       { label: 'Boleto 14 dias',   desconto: 2 },
  'prazo_21':            { label: 'Boleto 21 dias',   desconto: 0 },
  'prazo_28':            { label: 'Boleto 28 dias',   desconto: 0 },
  'condicoes_especiais': { label: 'Cartão de crédito',desconto: 0 }
};

// Login de cliente
async function loginCliente(req, res) {
  const { cpfCnpj, senha } = req.body;

  if (!cpfCnpj || !senha) {
    return res.status(400).json({ mensagem: 'CPF/CNPJ e senha são obrigatórios.' });
  }

  try {
    const cliente = await clienteModel.buscarPorCpfCnpj(cpfCnpj);

    if (!cliente) {
      return res.status(401).json({ mensagem: 'CPF/CNPJ ou senha incorretos.' });
    }

    if (!cliente.ativo) {
      return res.status(403).json({ mensagem: 'Sua conta está desativada. Entre em contato com o suporte.' });
    }

    // Verifica se é primeiro acesso via senha temporária
    if (cliente.primeiro_acesso && cliente.senha_temporaria) {
      if (senha === cliente.senha_temporaria) {
        return res.json({
          primeiroAcesso: true,
          mensagem: 'Primeiro acesso detectado. Por favor, crie uma nova senha.',
          clienteId: cliente.id
        });
      }
    }

    // Verifica a senha definitiva
    if (!cliente.senha_hash) {
      return res.status(401).json({ mensagem: 'Senha não configurada. Use a senha temporária.' });
    }

    const senhaCorreta = await bcrypt.compare(senha, cliente.senha_hash);
    if (!senhaCorreta) {
      return res.status(401).json({ mensagem: 'CPF/CNPJ ou senha incorretos.' });
    }

    // Gera token JWT
    const formasLiberadas = Array.isArray(cliente.formas_pagamento_liberadas)
      ? cliente.formas_pagamento_liberadas
      : [];

    const token = jwt.sign(
      {
        id: cliente.id,
        nome: cliente.nome,
        tipo: 'cliente',
        tipoCliente: cliente.tipo_cliente,
        tabelaPrecoId: cliente.tabela_preco_bling_id,
        formaPagamento: cliente.forma_pagamento,
        formasPagamentoLiberadas: formasLiberadas
      },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
    );

    const forma = FORMAS_PAGAMENTO[cliente.forma_pagamento];

    res.json({
      token,
      usuario: {
        id: cliente.id,
        nome: cliente.nome,
        tipo: 'cliente',
        tipoCliente: cliente.tipo_cliente,
        tabelaPrecoId: cliente.tabela_preco_bling_id,
        formaPagamento: cliente.forma_pagamento,
        formasPagamentoLiberadas: formasLiberadas,
        formaPagamentoLabel: forma?.label || cliente.forma_pagamento,
        descontoPercentual: forma?.desconto || 0
      }
    });
  } catch (erro) {
    console.error('Erro no login do cliente:', erro);
    res.status(500).json({ mensagem: 'Erro interno. Tente novamente.' });
  }
}

// Login de administrador
async function loginAdmin(req, res) {
  const { usuario, senha } = req.body;

  if (!usuario || !senha) {
    return res.status(400).json({ mensagem: 'Usuário e senha são obrigatórios.' });
  }

  try {
    const resultado = await db.query(
      'SELECT * FROM admins WHERE usuario = $1 AND ativo = true',
      [usuario]
    );
    const admin = resultado.rows[0];

    if (!admin) {
      return res.status(401).json({ mensagem: 'Usuário ou senha incorretos.' });
    }

    const senhaCorreta = await bcrypt.compare(senha, admin.senha_hash);
    if (!senhaCorreta) {
      return res.status(401).json({ mensagem: 'Usuário ou senha incorretos.' });
    }

    const tipoAdmin = admin.tipo || 'admin';
    const token = jwt.sign(
      { id: admin.id, nome: admin.nome, tipo: tipoAdmin },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
    );

    res.json({
      token,
      usuario: {
        id: admin.id,
        nome: admin.nome,
        tipo: tipoAdmin
      }
    });
  } catch (erro) {
    console.error('Erro no login do admin:', erro);
    res.status(500).json({ mensagem: 'Erro interno. Tente novamente.' });
  }
}

// Troca de senha no primeiro acesso
async function definirNovaSenha(req, res) {
  const { clienteId, novaSenha } = req.body;

  if (!clienteId || !novaSenha) {
    return res.status(400).json({ mensagem: 'Dados incompletos.' });
  }

  if (novaSenha.length < 6) {
    return res.status(400).json({ mensagem: 'A senha deve ter pelo menos 6 caracteres.' });
  }

  try {
    const senhaHash = await bcrypt.hash(novaSenha, 10);

    await clienteModel.atualizar(clienteId, {
      senhaHash,
      senhaTemporaria: null,
      primeiroAcesso: false
    });

    // Faz login automático após definir a senha
    const cliente = await clienteModel.buscarPorId(clienteId);
    const forma = FORMAS_PAGAMENTO[cliente.forma_pagamento];
    const formasLiberadas2 = Array.isArray(cliente.formas_pagamento_liberadas)
      ? cliente.formas_pagamento_liberadas : [];

    const token = jwt.sign(
      {
        id: cliente.id,
        nome: cliente.nome,
        tipo: 'cliente',
        tipoCliente: cliente.tipo_cliente,
        tabelaPrecoId: cliente.tabela_preco_bling_id,
        formaPagamento: cliente.forma_pagamento,
        formasPagamentoLiberadas: formasLiberadas2
      },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
    );

    res.json({
      mensagem: 'Senha definida com sucesso!',
      token,
      usuario: {
        id: cliente.id,
        nome: cliente.nome,
        tipo: 'cliente',
        tipoCliente: cliente.tipo_cliente,
        formaPagamento: cliente.forma_pagamento,
        formasPagamentoLiberadas: formasLiberadas2,
        formaPagamentoLabel: forma?.label,
        descontoPercentual: forma?.desconto || 0
      }
    });
  } catch (erro) {
    console.error('Erro ao definir nova senha:', erro);
    res.status(500).json({ mensagem: 'Erro interno. Tente novamente.' });
  }
}

// Retorna dados do usuário autenticado
async function perfil(req, res) {
  const { id, tipo } = req.usuario;
  const FORMAS_PAGAMENTO_MAP = FORMAS_PAGAMENTO;

  try {
    if (tipo === 'admin' || tipo === 'funcionario') {
      const resultado = await db.query(
        'SELECT id, nome, usuario FROM admins WHERE id = $1',
        [id]
      );
      return res.json({ usuario: { ...resultado.rows[0], tipo } });
    }

    const cliente = await clienteModel.buscarPorId(id);
    if (!cliente) return res.status(404).json({ mensagem: 'Usuário não encontrado.' });

    const forma = FORMAS_PAGAMENTO_MAP[cliente.forma_pagamento];

    res.json({
      usuario: {
        ...cliente,
        tipo: 'cliente',
        formaPagamentoLabel: forma?.label,
        descontoPercentual: forma?.desconto || 0
      }
    });
  } catch (erro) {
    res.status(500).json({ mensagem: 'Erro ao buscar perfil.' });
  }
}

module.exports = { loginCliente, loginAdmin, definirNovaSenha, perfil };
