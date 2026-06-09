const categoriaModel = require('../models/categoriaModel');
const blingService = require('../services/bling');
const db = require('../database');

async function sincronizar(req, res) {
  try {
    const categorias = await blingService.buscarCategorias();

    if (!categorias || categorias.length === 0) {
      return res.json({ mensagem: 'Nenhuma categoria encontrada no Bling.', sincronizadas: 0 });
    }

    const blingIds = categorias.map(c => c.id);

    // Zera categoria_id dos produtos que apontam para categorias removidas do Bling
    await db.query(
      'UPDATE produtos SET categoria_id = NULL WHERE categoria_id IN (SELECT id FROM categorias WHERE bling_id <> ALL($1))',
      [blingIds]
    );

    // Remove categorias que não existem mais no Bling
    const removidas = await db.query(
      'DELETE FROM categorias WHERE bling_id <> ALL($1)',
      [blingIds]
    );

    let sincronizadas = 0;
    const erros = [];

    for (const c of categorias) {
      try {
        await categoriaModel.upsert({
          blingId: c.id,
          nome: c.descricao || c.nome || 'Sem nome',
          categoriaPai: c.categoriaPai?.id || null
        });
        sincronizadas++;
      } catch (e) {
        erros.push({ nome: c.descricao || c.id, erro: e.message });
      }
    }

    res.json({
      mensagem: `${sincronizadas} categorias sincronizadas${removidas.rowCount > 0 ? `, ${removidas.rowCount} removidas` : ''}.`,
      sincronizadas,
      removidas: removidas.rowCount,
      erros: erros.length > 0 ? erros : undefined
    });
  } catch (erro) {
    console.error('Erro ao sincronizar categorias:', erro);
    res.status(500).json({ mensagem: `Erro ao sincronizar: ${erro.message}` });
  }
}

async function listar(req, res) {
  try {
    const somenteComProdutos = req.query.somenteComProdutos === 'true';
    const categorias = await categoriaModel.listar({ somenteComProdutos });
    res.json(categorias);
  } catch (erro) {
    console.error('Erro ao listar categorias:', erro);
    res.status(500).json({ mensagem: 'Erro ao listar categorias.' });
  }
}

module.exports = { sincronizar, listar };
