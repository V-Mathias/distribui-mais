const categoriaModel = require('../models/categoriaModel');
const blingService = require('../services/bling');

async function sincronizar(req, res) {
  try {
    const categorias = await blingService.buscarCategorias();

    if (!categorias || categorias.length === 0) {
      return res.json({ mensagem: 'Nenhuma categoria encontrada no Bling.', sincronizadas: 0 });
    }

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
      mensagem: `${sincronizadas} categorias sincronizadas com sucesso!`,
      sincronizadas,
      erros: erros.length > 0 ? erros : undefined
    });
  } catch (erro) {
    console.error('Erro ao sincronizar categorias:', erro);
    res.status(500).json({ mensagem: `Erro ao sincronizar: ${erro.message}` });
  }
}

async function listar(req, res) {
  try {
    const categorias = await categoriaModel.listar();
    res.json(categorias);
  } catch (erro) {
    console.error('Erro ao listar categorias:', erro);
    res.status(500).json({ mensagem: 'Erro ao listar categorias.' });
  }
}

module.exports = { sincronizar, listar };
