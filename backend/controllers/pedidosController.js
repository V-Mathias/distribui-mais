// Controller de Pedidos — criação, listagem e integração com Bling
const pedidoModel = require('../models/pedidoModel');
const clienteModel = require('../models/clienteModel');
const produtoModel = require('../models/produtoModel');
const blingService = require('../services/bling');

// Formas de pagamento e respectivos descontos
const FORMAS_PAGAMENTO = {
  'a_vista':             { label: 'PIX',                desconto: 5 },
  'antecipado_7':        { label: 'Boleto 7 dias',      desconto: 3 },
  'antecipado_14':       { label: 'Boleto 14 dias',     desconto: 2 },
  'prazo_21':            { label: 'Boleto 21 dias',     desconto: 0 },
  'prazo_28':            { label: 'Boleto 28 dias',     desconto: 0 },
  'fechamento_30':       { label: 'Boleto Fechamento',  desconto: 0 },
  'condicoes_especiais': { label: 'Cartão de crédito',  desconto: 0 }
};

// Status permitidos por tipo de usuário
const STATUS_FUNCIONARIO = ['em_preparacao', 'pronto_entrega', 'pronto_retirada'];
const STATUS_ADMIN      = ['pagamento_confirmado', 'aprovado', ...STATUS_FUNCIONARIO];

// Cria novo pedido e envia para o Bling
async function criar(req, res) {
  const clienteId = req.usuario.id;
  const { itens, observacoes, formaPagamento: formaSolicitada, tipoEntrega, enderecoEntrega } = req.body;

  if (!itens || !Array.isArray(itens) || itens.length === 0) {
    return res.status(400).json({ mensagem: 'O pedido deve conter pelo menos um item.' });
  }

  try {
    const cliente = await clienteModel.buscarPorId(clienteId);
    if (!cliente || !cliente.ativo) {
      return res.status(403).json({ mensagem: 'Conta de cliente inativa.' });
    }

    // Valida forma de pagamento: deve estar nas formas liberadas (ou ser a padrão)
    let formaPagamento;
    if (formaSolicitada) {
      const liberadas = Array.isArray(cliente.formas_pagamento_liberadas) && cliente.formas_pagamento_liberadas.length > 0
        ? cliente.formas_pagamento_liberadas
        : (cliente.forma_pagamento ? [cliente.forma_pagamento] : []);

      if (!liberadas.includes(formaSolicitada)) {
        return res.status(400).json({ mensagem: 'Forma de pagamento não permitida para este cliente.' });
      }
      formaPagamento = formaSolicitada;
    } else {
      formaPagamento = cliente.forma_pagamento;
    }

    const desconto = FORMAS_PAGAMENTO[formaPagamento]?.desconto || 0;

    // Monta itens do pedido com preços do banco
    const itensProcessados = [];
    let subtotal = 0;

    for (const item of itens) {
      const produto = await produtoModel.buscarPorId(item.produtoId);
      if (!produto || !produto.ativo) {
        return res.status(400).json({ mensagem: `Produto não encontrado ou inativo: ${item.produtoId}` });
      }

      const preco = parseFloat(produto.preco_base);
      const qtd = parseInt(item.quantidade);

      if (qtd <= 0) {
        return res.status(400).json({ mensagem: 'Quantidade deve ser maior que zero.' });
      }

      const subItem = parseFloat((preco * qtd).toFixed(2));
      subtotal += subItem;

      itensProcessados.push({
        produtoId: produto.id,
        blingProdutoId: produto.bling_id,
        nomeProduto: produto.nome,
        codigoProduto: produto.codigo,
        quantidade: qtd,
        precoUnitario: preco,
        subtotal: subItem,
        observacoes: item.observacoes || null
      });
    }

    const valorDesconto = parseFloat((subtotal * desconto / 100).toFixed(2));
    const total = parseFloat((subtotal - valorDesconto).toFixed(2));

    const pedido = await pedidoModel.criar(
      {
        clienteId,
        formaPagamento,
        descontoPercentual: desconto,
        subtotal,
        total,
        observacoes: observacoes || null,
        tipoEntrega: tipoEntrega || null,
        enderecoEntrega: enderecoEntrega || null
      },
      itensProcessados
    );

    enviarParaBling(pedido, cliente, itensProcessados, total, formaPagamento).catch(err => {
      console.error(`Erro ao enviar pedido ${pedido.id} para o Bling:`, err.message);
    });

    res.status(201).json({
      mensagem: 'Pedido realizado com sucesso! Você receberá a confirmação em breve.',
      pedido: {
        id: pedido.id,
        formaPagamento,
        formaPagamentoLabel: FORMAS_PAGAMENTO[formaPagamento]?.label,
        descontoPercentual: desconto,
        subtotal,
        total,
        tipoEntrega: pedido.tipo_entrega,
        enderecoEntrega: pedido.endereco_entrega,
        itens: itensProcessados,
        criadoEm: pedido.criado_em
      }
    });
  } catch (erro) {
    console.error('Erro ao criar pedido:', erro);
    res.status(500).json({ mensagem: 'Erro ao processar pedido. Tente novamente.' });
  }
}

async function enviarParaBling(pedido, cliente, itens, total, formaPagamento) {
  if (!cliente.bling_id) {
    console.log(`Cliente ${cliente.id} não tem ID no Bling. Pedido salvo apenas localmente.`);
    return;
  }

  const descontoPercentual = FORMAS_PAGAMENTO[formaPagamento]?.desconto || 0;

  const pedidoBling = await blingService.criarPedido({
    blingClienteId: cliente.bling_id,
    nomeCliente: cliente.nome,
    tabelaPrecoId: cliente.tabela_preco_bling_id,
    formaPagamento,
    descontoPercentual,
    total,
    itens: itens.map(i => ({
      blingProdutoId: i.blingProdutoId,
      quantidade: i.quantidade,
      precoUnitario: i.precoUnitario
    }))
  });

  if (pedidoBling) {
    await pedidoModel.atualizarBlingId(pedido.id, pedidoBling.id, pedidoBling.numero);
    console.log(`Pedido ${pedido.id} enviado ao Bling. ID Bling: ${pedidoBling.id}`);
  }
}

// Lista pedidos (admin vê todos, cliente vê os seus)
async function listar(req, res) {
  const { pagina = 1, limite = 20, dataInicio, dataFim, clienteId, status, busca } = req.query;
  const usuario = req.usuario;

  try {
    const filtros = {
      pagina: parseInt(pagina),
      limite: parseInt(limite),
      dataInicio: dataInicio || null,
      dataFim: dataFim || null,
      status: status || null,
      busca: busca || null
    };

    if (usuario.tipo === 'cliente') {
      filtros.clienteId = usuario.id;
    } else if (clienteId) {
      filtros.clienteId = parseInt(clienteId);
    }

    const resultado = await pedidoModel.listar(filtros);
    res.json(resultado);
  } catch (erro) {
    console.error('Erro ao listar pedidos:', erro);
    res.status(500).json({ mensagem: 'Erro ao buscar pedidos.' });
  }
}

// Busca pedido específico por ID
async function buscarPorId(req, res) {
  const usuario = req.usuario;
  const clienteId = usuario.tipo === 'cliente' ? usuario.id : null;

  try {
    const pedido = await pedidoModel.buscarPorId(req.params.id, clienteId);
    if (!pedido) return res.status(404).json({ mensagem: 'Pedido não encontrado.' });

    const forma = FORMAS_PAGAMENTO[pedido.forma_pagamento];
    pedido.forma_pagamento_label = forma?.label || pedido.forma_pagamento;

    res.json(pedido);
  } catch (erro) {
    res.status(500).json({ mensagem: 'Erro ao buscar pedido.' });
  }
}

// Resumo do dashboard (apenas admin)
async function resumoDashboard(req, res) {
  try {
    const resumo = await pedidoModel.resumoDashboard();
    res.json(resumo);
  } catch (erro) {
    console.error('Erro ao buscar resumo:', erro);
    res.status(500).json({ mensagem: 'Erro ao buscar resumo do dashboard.' });
  }
}

// Atualiza status do pedido (admin ou funcionário)
async function atualizarStatus(req, res) {
  const { id } = req.params;
  const { status } = req.body;
  const tipo = req.usuario.tipo;

  if (!status) {
    return res.status(400).json({ mensagem: 'Status é obrigatório.' });
  }

  const statusPermitidos = tipo === 'admin' ? STATUS_ADMIN : STATUS_FUNCIONARIO;
  if (!statusPermitidos.includes(status)) {
    return res.status(403).json({ mensagem: `Status "${status}" não permitido para ${tipo}.` });
  }

  try {
    const pedido = await pedidoModel.atualizarStatus(id, status);
    if (!pedido) return res.status(404).json({ mensagem: 'Pedido não encontrado.' });
    res.json({ mensagem: 'Status atualizado com sucesso!', pedido });
  } catch (erro) {
    console.error('Erro ao atualizar status:', erro);
    res.status(500).json({ mensagem: 'Erro ao atualizar status.' });
  }
}

module.exports = { criar, listar, buscarPorId, resumoDashboard, atualizarStatus };
