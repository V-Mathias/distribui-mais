// Model de Pedidos — operações no banco de dados
const db = require('../database');

// Cria pedido com seus itens (transação atômica)
async function criar(dadosPedido, itens) {
  const client = await db.connect();

  try {
    await client.query('BEGIN');

    const pedidoResult = await client.query(
      `INSERT INTO pedidos (cliente_id, bling_pedido_id, numero_pedido, forma_pagamento,
              desconto_percentual, subtotal, total, observacoes, tipo_entrega, endereco_entrega, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'aguardando_aprovacao')
       RETURNING *`,
      [
        dadosPedido.clienteId,
        dadosPedido.blingPedidoId || null,
        dadosPedido.numeroPedido || null,
        dadosPedido.formaPagamento,
        dadosPedido.descontoPercentual || 0,
        dadosPedido.subtotal,
        dadosPedido.total,
        dadosPedido.observacoes || null,
        dadosPedido.tipoEntrega || null,
        dadosPedido.enderecoEntrega || null
      ]
    );

    const pedido = pedidoResult.rows[0];

    for (const item of itens) {
      await client.query(
        `INSERT INTO pedido_itens (pedido_id, produto_id, bling_produto_id, nome_produto, codigo_produto, quantidade, preco_unitario, subtotal, observacoes)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          pedido.id,
          item.produtoId || null,
          item.blingProdutoId || null,
          item.nomeProduto,
          item.codigoProduto || null,
          item.quantidade,
          item.precoUnitario,
          item.subtotal,
          item.observacoes || null
        ]
      );
    }

    await client.query('COMMIT');
    return pedido;

  } catch (erro) {
    await client.query('ROLLBACK');
    throw erro;
  } finally {
    client.release();
  }
}

// Busca pedido por ID com seus itens e dados do cliente
async function buscarPorId(id, clienteId = null) {
  let query = `
    SELECT p.*,
      c.nome AS cliente_nome, c.cpf_cnpj AS cliente_cpf_cnpj, c.telefone AS cliente_telefone,
      json_agg(
        json_build_object(
          'id', pi.id,
          'nome_produto', pi.nome_produto,
          'codigo_produto', pi.codigo_produto,
          'quantidade', pi.quantidade,
          'preco_unitario', pi.preco_unitario,
          'subtotal', pi.subtotal,
          'observacoes', pi.observacoes
        )
        ORDER BY pi.id ASC
      ) AS itens
    FROM pedidos p
    JOIN clientes c ON c.id = p.cliente_id
    LEFT JOIN pedido_itens pi ON pi.pedido_id = p.id
    WHERE p.id = $1`;

  const params = [id];

  if (clienteId) {
    params.push(clienteId);
    query += ` AND p.cliente_id = $2`;
  }

  query += ' GROUP BY p.id, c.nome, c.cpf_cnpj, c.telefone';

  const resultado = await db.query(query, params);
  return resultado.rows[0] || null;
}

// Lista pedidos com filtros
async function listar({ clienteId = null, dataInicio = null, dataFim = null, status = null, busca = null, pagina = 1, limite = 20 } = {}) {
  const offset = (pagina - 1) * limite;
  const params = [];
  let where = 'WHERE 1=1';

  if (clienteId) {
    params.push(clienteId);
    where += ` AND p.cliente_id = $${params.length}`;
  }
  if (busca) {
    params.push(`%${busca}%`);
    where += ` AND (c.nome ILIKE $${params.length} OR c.cpf_cnpj ILIKE $${params.length})`;
  }
  if (dataInicio) {
    params.push(dataInicio);
    where += ` AND p.criado_em >= $${params.length}`;
  }
  if (dataFim) {
    params.push(dataFim + ' 23:59:59');
    where += ` AND p.criado_em <= $${params.length}`;
  }
  if (status) {
    if (Array.isArray(status)) {
      const placeholders = status.map((_, i) => `$${params.length + i + 1}`).join(', ');
      params.push(...status);
      where += ` AND p.status IN (${placeholders})`;
    } else {
      params.push(status);
      where += ` AND p.status = $${params.length}`;
    }
  }

  params.push(limite, offset);

  const resultado = await db.query(
    `SELECT p.id, p.numero_pedido, p.forma_pagamento, p.desconto_percentual, p.subtotal, p.total,
            p.status, p.tipo_entrega, p.bling_pedido_id, p.criado_em,
            c.nome AS cliente_nome, c.cpf_cnpj AS cliente_cpf_cnpj,
            (SELECT COUNT(*) FROM pedido_itens WHERE pedido_id = p.id) AS total_itens
     FROM pedidos p
     JOIN clientes c ON c.id = p.cliente_id
     ${where}
     ORDER BY p.criado_em DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );

  const totalParams = params.slice(0, -2);
  const total = await db.query(
    `SELECT COUNT(*) FROM pedidos p JOIN clientes c ON c.id = p.cliente_id ${where}`,
    totalParams
  );

  return {
    dados: resultado.rows,
    total: parseInt(total.rows[0].count),
    pagina,
    totalPaginas: Math.ceil(parseInt(total.rows[0].count) / limite)
  };
}

// Resumo para o dashboard do admin
async function resumoDashboard() {
  // Data e mês atual no fuso de Brasília
  const agora = new Date();
  const hoje = agora.toLocaleDateString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric', month: '2-digit', day: '2-digit'
  }).split('/').reverse().join('-'); // "2026-05-03"
  const anoMes = hoje.substring(0, 7); // "2026-05"

  const [pedidosHoje, totalHoje, totalGeral, porStatus, pendentes] = await Promise.all([
    db.query(
      `SELECT COUNT(*) AS total FROM pedidos
       WHERE DATE(criado_em AT TIME ZONE 'America/Sao_Paulo') = $1`,
      [hoje]
    ),
    db.query(
      `SELECT COALESCE(SUM(total), 0) AS valor FROM pedidos
       WHERE DATE(criado_em AT TIME ZONE 'America/Sao_Paulo') = $1`,
      [hoje]
    ),
    db.query(
      `SELECT COALESCE(SUM(total), 0) AS valor FROM pedidos
       WHERE TO_CHAR(criado_em AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM') = $1`,
      [anoMes]
    ),
    db.query(`SELECT status, COUNT(*) AS total FROM pedidos GROUP BY status ORDER BY total DESC`),
    db.query(`SELECT COUNT(*) AS total FROM pedidos WHERE status = 'aguardando_aprovacao'`)
  ]);

  return {
    pedidosHoje: parseInt(pedidosHoje.rows[0].total),
    totalHoje: parseFloat(totalHoje.rows[0].valor),
    totalMes: parseFloat(totalGeral.rows[0].valor),
    porStatus: porStatus.rows,
    pendentes: parseInt(pendentes.rows[0].total)
  };
}

// Atualiza ID do Bling no pedido após criação na API
async function atualizarBlingId(pedidoId, blingPedidoId, numeroPedido) {
  await db.query(
    'UPDATE pedidos SET bling_pedido_id = $1, numero_pedido = $2 WHERE id = $3',
    [blingPedidoId, numeroPedido, pedidoId]
  );
}

// Atualiza status do pedido
async function atualizarStatus(pedidoId, novoStatus) {
  const resultado = await db.query(
    'UPDATE pedidos SET status = $1 WHERE id = $2 RETURNING *',
    [novoStatus, pedidoId]
  );
  return resultado.rows[0] || null;
}

module.exports = {
  criar,
  buscarPorId,
  listar,
  resumoDashboard,
  atualizarBlingId,
  atualizarStatus
};
