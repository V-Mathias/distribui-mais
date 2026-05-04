const db = require('../database');

async function upsert(dados) {
  const resultado = await db.query(
    `INSERT INTO categorias (bling_id, nome, categoria_pai)
     VALUES ($1, $2, $3)
     ON CONFLICT (bling_id) DO UPDATE SET
       nome = EXCLUDED.nome,
       categoria_pai = EXCLUDED.categoria_pai
     RETURNING *`,
    [dados.blingId, dados.nome, dados.categoriaPai || null]
  );
  return resultado.rows[0];
}

async function listar() {
  const resultado = await db.query(
    'SELECT * FROM categorias ORDER BY nome ASC'
  );
  return resultado.rows;
}

async function buscarPorBlingId(blingId) {
  const resultado = await db.query(
    'SELECT id FROM categorias WHERE bling_id = $1',
    [blingId]
  );
  return resultado.rows[0] || null;
}

module.exports = { upsert, listar, buscarPorBlingId };
