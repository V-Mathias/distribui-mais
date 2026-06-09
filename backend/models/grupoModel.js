// Model de Grupos de Produtos
const db = require('../database');

async function listar({ pagina = 1, limite = 50, busca = '', ativo = null, categoriaId = null } = {}) {
  const offset = (pagina - 1) * limite;
  const params = [];
  let where = 'WHERE 1=1';

  if (busca) {
    params.push(`%${busca}%`);
    where += ` AND g.nome ILIKE $${params.length}`;
  }
  if (ativo !== null) {
    params.push(ativo);
    where += ` AND g.ativo = $${params.length}`;
  }
  if (categoriaId) {
    params.push(parseInt(categoriaId));
    where += ` AND g.categoria_id = $${params.length}`;
  }

  params.push(limite, offset);

  const resultado = await db.query(
    `SELECT g.id, g.nome, g.descricao, g.categoria_id, g.ativo, g.criado_em,
      c.nome AS categoria_nome,
      COUNT(DISTINCT gpi.produto_id)::int AS total_produtos,
      MIN(p.preco_base) AS preco_minimo
     FROM grupos_produtos g
     LEFT JOIN categorias c ON c.id = g.categoria_id
     LEFT JOIN grupo_produto_itens gpi ON gpi.grupo_id = g.id
     LEFT JOIN produtos p ON p.id = gpi.produto_id
     ${where}
     GROUP BY g.id, c.nome
     ORDER BY g.nome ASC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );

  const totalParams = params.slice(0, -2);
  const total = await db.query(
    `SELECT COUNT(*) FROM grupos_produtos g ${where}`,
    totalParams
  );

  return {
    dados: resultado.rows,
    total: parseInt(total.rows[0].count),
    pagina,
    totalPaginas: Math.ceil(parseInt(total.rows[0].count) / limite)
  };
}

async function buscarPorId(id) {
  const grupo = await db.query(
    `SELECT g.*, c.nome AS categoria_nome
     FROM grupos_produtos g
     LEFT JOIN categorias c ON c.id = g.categoria_id
     WHERE g.id = $1`,
    [id]
  );
  if (!grupo.rows[0]) return null;

  const itens = await db.query(
    `SELECT gpi.id, gpi.ordem, p.id AS produto_id, p.nome, p.preco_base, p.foto_url, p.codigo,
      COALESCE(
        json_agg(
          json_build_object('id', pf.id, 'filename', pf.filename, 'ordem', pf.ordem)
          ORDER BY pf.ordem ASC
        ) FILTER (WHERE pf.id IS NOT NULL),
        '[]'
      ) AS fotos
     FROM grupo_produto_itens gpi
     JOIN produtos p ON p.id = gpi.produto_id
     LEFT JOIN produto_fotos pf ON pf.produto_id = p.id
     WHERE gpi.grupo_id = $1
     GROUP BY gpi.id, gpi.ordem, p.id, p.nome, p.preco_base, p.foto_url, p.codigo
     ORDER BY gpi.ordem ASC`,
    [id]
  );

  return { ...grupo.rows[0], itens: itens.rows };
}

async function criar(dados) {
  const resultado = await db.query(
    `INSERT INTO grupos_produtos (nome, descricao, categoria_id, ativo)
     VALUES ($1, $2, $3, $4) RETURNING *`,
    [dados.nome, dados.descricao ?? null, dados.categoriaId ?? null, dados.ativo !== false]
  );
  return resultado.rows[0];
}

async function atualizar(id, dados) {
  const campos = [];
  const valores = [];

  if (dados.nome !== undefined)       { campos.push(`nome = $${campos.length + 1}`);        valores.push(dados.nome); }
  if (dados.descricao !== undefined)  { campos.push(`descricao = $${campos.length + 1}`);   valores.push(dados.descricao ?? null); }
  if (dados.categoriaId !== undefined){ campos.push(`categoria_id = $${campos.length + 1}`);valores.push(dados.categoriaId ?? null); }
  if (dados.ativo !== undefined)      { campos.push(`ativo = $${campos.length + 1}`);        valores.push(Boolean(dados.ativo)); }

  if (campos.length === 0) return null;

  valores.push(id);
  const resultado = await db.query(
    `UPDATE grupos_produtos SET ${campos.join(', ')} WHERE id = $${valores.length} RETURNING *`,
    valores
  );
  return resultado.rows[0] || null;
}

async function excluir(id) {
  const resultado = await db.query(
    'DELETE FROM grupos_produtos WHERE id = $1 RETURNING id',
    [id]
  );
  return resultado.rows[0] || null;
}

// Substitui todos os itens do grupo
async function atualizarItens(grupoId, itens) {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM grupo_produto_itens WHERE grupo_id = $1', [grupoId]);
    for (const item of itens) {
      await client.query(
        'INSERT INTO grupo_produto_itens (grupo_id, produto_id, ordem) VALUES ($1, $2, $3)',
        [grupoId, item.produtoId, item.ordem ?? 0]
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

// Retorna grupos ativos com dados para o catálogo
async function listarParaCatalogo(categoriaId = null) {
  const params = [];
  let filtroCategoria = '';
  if (categoriaId) {
    params.push(parseInt(categoriaId));
    filtroCategoria = `AND g.categoria_id = $${params.length}`;
  }

  const resultado = await db.query(
    `SELECT g.id, g.nome, g.descricao, g.categoria_id,
      MIN(p.preco_base) AS preco_minimo,
      COUNT(DISTINCT gpi.produto_id)::int AS total_produtos,
      (SELECT p2.foto_url
       FROM grupo_produto_itens gpi2
       JOIN produtos p2 ON p2.id = gpi2.produto_id AND p2.ativo = true
       WHERE gpi2.grupo_id = g.id
       ORDER BY gpi2.ordem ASC LIMIT 1) AS foto_principal,
      (SELECT pf2.filename
       FROM grupo_produto_itens gpi3
       JOIN produtos p3 ON p3.id = gpi3.produto_id AND p3.ativo = true
       JOIN produto_fotos pf2 ON pf2.produto_id = p3.id
       WHERE gpi3.grupo_id = g.id
       ORDER BY gpi3.ordem ASC, pf2.ordem ASC LIMIT 1) AS foto_filename_principal
     FROM grupos_produtos g
     JOIN grupo_produto_itens gpi ON gpi.grupo_id = g.id
     JOIN produtos p ON p.id = gpi.produto_id AND p.ativo = true
     WHERE g.ativo = true ${filtroCategoria}
     GROUP BY g.id
     HAVING COUNT(DISTINCT gpi.produto_id) > 0
     ORDER BY g.nome ASC`,
    params
  );

  return resultado.rows;
}

module.exports = {
  listar,
  buscarPorId,
  criar,
  atualizar,
  excluir,
  atualizarItens,
  listarParaCatalogo
};
