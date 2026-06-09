// Model de Produtos — operações no banco de dados
const db = require('../database');

// Busca produto por ID
async function buscarPorId(id) {
  const resultado = await db.query(
    `SELECT p.*,
      COALESCE(
        json_agg(
          json_build_object('id', pf.id, 'filename', pf.filename, 'ordem', pf.ordem)
          ORDER BY pf.ordem ASC
        ) FILTER (WHERE pf.id IS NOT NULL),
        '[]'
      ) AS fotos
     FROM produtos p
     LEFT JOIN produto_fotos pf ON pf.produto_id = p.id
     WHERE p.id = $1
     GROUP BY p.id`,
    [id]
  );
  return resultado.rows[0] || null;
}

// Busca produto pelo ID do Bling
async function buscarPorBlingId(blingId) {
  const resultado = await db.query(
    'SELECT * FROM produtos WHERE bling_id = $1',
    [blingId]
  );
  return resultado.rows[0] || null;
}

// Lista produtos ativos com fotos
async function listar({ pagina = 1, limite = 50, busca = '', ativo = true, categoriaId = null, somenteComCategoria = false, excluirGrupos = false } = {}) {
  const offset = (pagina - 1) * limite;
  const params = [];
  let where = 'WHERE 1=1';

  if (ativo !== null) {
    params.push(ativo);
    where += ` AND p.ativo = $${params.length}`;
  }
  if (busca) {
    params.push(`%${busca}%`);
    where += ` AND (p.nome ILIKE $${params.length} OR p.codigo ILIKE $${params.length})`;
  }
  if (categoriaId) {
    params.push(parseInt(categoriaId));
    where += ` AND p.categoria_id = $${params.length}`;
  }
  if (somenteComCategoria) {
    where += ` AND p.categoria_id IS NOT NULL`;
  }
  if (excluirGrupos) {
    where += ` AND p.id NOT IN (SELECT gpi.produto_id FROM grupo_produto_itens gpi JOIN grupos_produtos gp ON gp.id = gpi.grupo_id WHERE gp.ativo = true)`;
  }

  params.push(limite, offset);

  const resultado = await db.query(
    `SELECT p.id, p.bling_id, p.nome, p.descricao, p.codigo, p.preco_base, p.foto_url, p.categoria_id, p.ativo, p.sincronizado_em,
      COALESCE(
        json_agg(
          json_build_object('id', pf.id, 'filename', pf.filename, 'ordem', pf.ordem)
          ORDER BY pf.ordem ASC
        ) FILTER (WHERE pf.id IS NOT NULL),
        '[]'
      ) AS fotos
     FROM produtos p
     LEFT JOIN produto_fotos pf ON pf.produto_id = p.id
     ${where}
     GROUP BY p.id
     ORDER BY p.nome ASC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );

  const totalParams = params.slice(0, -2);
  const total = await db.query(
    `SELECT COUNT(*) FROM produtos p ${where}`,
    totalParams
  );

  return {
    dados: resultado.rows,
    total: parseInt(total.rows[0].count),
    pagina,
    totalPaginas: Math.ceil(parseInt(total.rows[0].count) / limite)
  };
}

// Cria ou atualiza produto (upsert por bling_id)
async function upsert(dados) {
  const resultado = await db.query(
    `INSERT INTO produtos (bling_id, nome, descricao, codigo, preco_base, foto_url, categoria_id, ativo, bling_foto_link, sincronizado_em)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, CURRENT_TIMESTAMP)
     ON CONFLICT (bling_id) DO UPDATE SET
       nome = EXCLUDED.nome,
       descricao = EXCLUDED.descricao,
       codigo = EXCLUDED.codigo,
       preco_base = EXCLUDED.preco_base,
       foto_url = COALESCE(EXCLUDED.foto_url, produtos.foto_url),
       categoria_id = EXCLUDED.categoria_id,
       bling_foto_link = COALESCE(EXCLUDED.bling_foto_link, produtos.bling_foto_link),
       sincronizado_em = CURRENT_TIMESTAMP,
       atualizado_em = CURRENT_TIMESTAMP
     RETURNING *`,
    [dados.blingId, dados.nome, dados.descricao ?? null, dados.codigo ?? null, dados.precoBase || 0, dados.fotoUrl ?? null, dados.categoriaId ?? null, true, dados.blingFotoLink ?? null]
  );
  return resultado.rows[0];
}

// Atualiza dados editáveis do produto (admin)
async function atualizar(id, dados) {
  const campos = [];
  const valores = [];

  if (dados.nome !== undefined) { campos.push(`nome = $${campos.length + 1}`); valores.push(dados.nome); }
  if (dados.descricao !== undefined) { campos.push(`descricao = $${campos.length + 1}`); valores.push(dados.descricao); }
  if (dados.precoBase !== undefined) { campos.push(`preco_base = $${campos.length + 1}`); valores.push(dados.precoBase); }
  if (dados.ativo !== undefined) { campos.push(`ativo = $${campos.length + 1}`); valores.push(dados.ativo); }

  if (campos.length === 0) return null;

  campos.push(`atualizado_em = CURRENT_TIMESTAMP`);
  valores.push(id);

  const resultado = await db.query(
    `UPDATE produtos SET ${campos.join(', ')} WHERE id = $${valores.length} RETURNING *`,
    valores
  );
  return resultado.rows[0] || null;
}

// Adiciona foto ao produto
async function adicionarFoto(produtoId, filename) {
  // Conta fotos existentes para definir a ordem
  const count = await db.query(
    'SELECT COUNT(*) FROM produto_fotos WHERE produto_id = $1',
    [produtoId]
  );
  const ordem = parseInt(count.rows[0].count);

  const resultado = await db.query(
    'INSERT INTO produto_fotos (produto_id, filename, ordem) VALUES ($1, $2, $3) RETURNING *',
    [produtoId, filename, ordem]
  );
  return resultado.rows[0];
}

// Remove foto do produto
async function removerFoto(fotoId, produtoId) {
  const resultado = await db.query(
    'DELETE FROM produto_fotos WHERE id = $1 AND produto_id = $2 RETURNING filename',
    [fotoId, produtoId]
  );
  return resultado.rows[0] || null;
}

// Reordena fotos do produto
async function reordenarFotos(produtoId, ordem) {
  // ordem é um array de IDs na nova sequência
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    for (let i = 0; i < ordem.length; i++) {
      await client.query(
        'UPDATE produto_fotos SET ordem = $1 WHERE id = $2 AND produto_id = $3',
        [i, ordem[i], produtoId]
      );
    }
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

// Lista fotos de um produto
async function listarFotos(produtoId) {
  const resultado = await db.query(
    'SELECT * FROM produto_fotos WHERE produto_id = $1 ORDER BY ordem ASC',
    [produtoId]
  );
  return resultado.rows;
}

// Ativa ou desativa um conjunto de produtos por IDs
async function bulkAtualizarAtivo(ids, ativo) {
  if (!ids.length) return 0;
  const resultado = await db.query(
    `UPDATE produtos SET ativo = $1, atualizado_em = CURRENT_TIMESTAMP WHERE id = ANY($2::int[])`,
    [ativo, ids]
  );
  return resultado.rowCount;
}

module.exports = {
  buscarPorId,
  buscarPorBlingId,
  listar,
  upsert,
  atualizar,
  bulkAtualizarAtivo,
  adicionarFoto,
  removerFoto,
  reordenarFotos,
  listarFotos
};
