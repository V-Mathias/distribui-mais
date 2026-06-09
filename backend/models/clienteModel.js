// Model de Clientes — operações no banco de dados
const db = require('../database');
const bcrypt = require('bcryptjs');

// Busca cliente por CPF/CNPJ para autenticação
async function buscarPorCpfCnpj(cpfCnpj) {
  const cpfLimpo = cpfCnpj.replace(/\D/g, '');
  const resultado = await db.query(
    'SELECT * FROM clientes WHERE cpf_cnpj = $1 AND ativo = true',
    [cpfLimpo]
  );
  return resultado.rows[0] || null;
}

// Busca cliente por ID
async function buscarPorId(id) {
  const resultado = await db.query(
    `SELECT id, nome, cpf_cnpj, email, telefone, tipo_cliente, tabela_preco_bling_id, tabela_preco_nome,
            forma_pagamento, formas_pagamento_liberadas, endereco,
            endereco_logradouro, endereco_numero, endereco_complemento, endereco_bairro,
            endereco_cidade, endereco_estado, endereco_cep,
            primeiro_acesso, ativo, bling_id, criado_em
     FROM clientes WHERE id = $1`,
    [id]
  );
  return resultado.rows[0] || null;
}

// Lista todos os clientes com paginação e filtro
async function listar({ pagina = 1, limite = 50, busca = '', tipo = '', ativo = null } = {}) {
  const offset = (pagina - 1) * limite;
  const params = [];
  let where = 'WHERE 1=1';

  if (busca) {
    params.push(`%${busca}%`);
    where += ` AND (nome ILIKE $${params.length} OR cpf_cnpj ILIKE $${params.length})`;
  }
  if (tipo) {
    params.push(tipo);
    where += ` AND tipo_cliente = $${params.length}`;
  }
  if (ativo !== null) {
    params.push(ativo);
    where += ` AND ativo = $${params.length}`;
  }

  params.push(limite, offset);
  const resultado = await db.query(
    `SELECT id, nome, cpf_cnpj, email, telefone, tipo_cliente, tabela_preco_nome, forma_pagamento,
            formas_pagamento_liberadas, endereco, primeiro_acesso, ativo, bling_id, criado_em
     FROM clientes ${where}
     ORDER BY nome ASC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );

  const total = await db.query(`SELECT COUNT(*) FROM clientes ${where}`, params.slice(0, -2));

  return {
    dados: resultado.rows,
    total: parseInt(total.rows[0].count),
    pagina,
    totalPaginas: Math.ceil(parseInt(total.rows[0].count) / limite)
  };
}

// Cria novo cliente
async function criar(dados) {
  const cpfLimpo = dados.cpfCnpj.replace(/\D/g, '');
  const formasLiberadas = dados.formasPagamentoLiberadas
    ? JSON.stringify(dados.formasPagamentoLiberadas)
    : '[]';

  const resultado = await db.query(
    `INSERT INTO clientes (bling_id, nome, cpf_cnpj, email, telefone, tipo_cliente, tabela_preco_bling_id,
              tabela_preco_nome, forma_pagamento, formas_pagamento_liberadas, endereco,
              senha_hash, senha_temporaria, primeiro_acesso, ativo)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
     RETURNING id, nome, cpf_cnpj, email, tipo_cliente, forma_pagamento, formas_pagamento_liberadas, endereco, primeiro_acesso, ativo`,
    [
      dados.blingId || null,
      dados.nome,
      cpfLimpo,
      dados.email || null,
      dados.telefone || null,
      dados.tipoCliente || null,
      dados.tabelaPrecoId || null,
      dados.tabelaPrecoNome || null,
      dados.formaPagamento || null,
      formasLiberadas,
      dados.endereco || null,
      dados.senhaHash || null,
      dados.senhaTemporaria || null,
      true,
      true
    ]
  );
  return resultado.rows[0];
}

// Atualiza cliente existente
async function atualizar(id, dados) {
  const campos = [];
  const valores = [];

  if (dados.blingId !== undefined) { campos.push(`bling_id = $${campos.length + 1}`); valores.push(dados.blingId); }
  if (dados.nome !== undefined) { campos.push(`nome = $${campos.length + 1}`); valores.push(dados.nome); }
  if (dados.email !== undefined) { campos.push(`email = $${campos.length + 1}`); valores.push(dados.email); }
  if (dados.telefone !== undefined) { campos.push(`telefone = $${campos.length + 1}`); valores.push(dados.telefone); }
  if (dados.tipoCliente !== undefined) { campos.push(`tipo_cliente = $${campos.length + 1}`); valores.push(dados.tipoCliente); }
  if (dados.tabelaPrecoId !== undefined) { campos.push(`tabela_preco_bling_id = $${campos.length + 1}`); valores.push(dados.tabelaPrecoId); }
  if (dados.tabelaPrecoNome !== undefined) { campos.push(`tabela_preco_nome = $${campos.length + 1}`); valores.push(dados.tabelaPrecoNome); }
  if (dados.formaPagamento !== undefined) { campos.push(`forma_pagamento = $${campos.length + 1}`); valores.push(dados.formaPagamento); }
  if (dados.formasPagamentoLiberadas !== undefined) {
    campos.push(`formas_pagamento_liberadas = $${campos.length + 1}`);
    valores.push(JSON.stringify(dados.formasPagamentoLiberadas));
  }
  if (dados.endereco !== undefined) { campos.push(`endereco = $${campos.length + 1}`); valores.push(dados.endereco); }
  if (dados.ativo !== undefined) { campos.push(`ativo = $${campos.length + 1}`); valores.push(dados.ativo); }
  if (dados.senhaHash !== undefined) { campos.push(`senha_hash = $${campos.length + 1}`); valores.push(dados.senhaHash); }
  if (dados.senhaTemporaria !== undefined) { campos.push(`senha_temporaria = $${campos.length + 1}`); valores.push(dados.senhaTemporaria); }
  if (dados.primeiroAcesso !== undefined) { campos.push(`primeiro_acesso = $${campos.length + 1}`); valores.push(dados.primeiroAcesso); }

  if (campos.length === 0) return null;

  campos.push(`atualizado_em = CURRENT_TIMESTAMP`);
  valores.push(id);

  const resultado = await db.query(
    `UPDATE clientes SET ${campos.join(', ')} WHERE id = $${valores.length} RETURNING *`,
    valores
  );
  return resultado.rows[0] || null;
}

// Gera senha temporária aleatória de 8 caracteres
function gerarSenhaTemporaria() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let senha = '';
  for (let i = 0; i < 8; i++) {
    senha += chars[Math.floor(Math.random() * chars.length)];
  }
  return senha;
}

// Verifica se CPF/CNPJ já está cadastrado
async function verificarDuplicata(cpfCnpj, idExcluir = null) {
  const cpfLimpo = cpfCnpj.replace(/\D/g, '');
  const params = [cpfLimpo];
  let query = 'SELECT id FROM clientes WHERE cpf_cnpj = $1';

  if (idExcluir) {
    params.push(idExcluir);
    query += ` AND id != $2`;
  }

  const resultado = await db.query(query, params);
  return resultado.rows.length > 0;
}

module.exports = {
  buscarPorCpfCnpj,
  buscarPorId,
  listar,
  criar,
  atualizar,
  gerarSenhaTemporaria,
  verificarDuplicata
};
