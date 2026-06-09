// Controller de Grupos de Produtos
const grupoModel = require('../models/grupoModel');

async function listar(req, res) {
  const { pagina = 1, limite = 50, busca = '', ativo, categoriaId } = req.query;
  try {
    const resultado = await grupoModel.listar({
      pagina: parseInt(pagina),
      limite: parseInt(limite),
      busca,
      ativo: ativo === 'true' ? true : ativo === 'false' ? false : null,
      categoriaId: categoriaId || null
    });
    res.json(resultado);
  } catch (erro) {
    console.error('Erro ao listar grupos:', erro);
    res.status(500).json({ mensagem: 'Erro ao buscar grupos.' });
  }
}

async function buscarPorId(req, res) {
  try {
    const grupo = await grupoModel.buscarPorId(req.params.id);
    if (!grupo) return res.status(404).json({ mensagem: 'Grupo não encontrado.' });
    res.json(grupo);
  } catch (erro) {
    res.status(500).json({ mensagem: 'Erro ao buscar grupo.' });
  }
}

async function criar(req, res) {
  const { nome, descricao, categoriaId, itens = [], ativo } = req.body;
  if (!nome) return res.status(400).json({ mensagem: 'Nome é obrigatório.' });
  try {
    const grupo = await grupoModel.criar({ nome, descricao, categoriaId, ativo });
    if (itens.length > 0) {
      await grupoModel.atualizarItens(grupo.id, itens);
    }
    const grupoCriado = await grupoModel.buscarPorId(grupo.id);
    res.status(201).json({ mensagem: 'Grupo criado com sucesso!', grupo: grupoCriado });
  } catch (erro) {
    console.error('Erro ao criar grupo:', erro);
    res.status(500).json({ mensagem: 'Erro ao criar grupo.' });
  }
}

async function atualizar(req, res) {
  const { id } = req.params;
  const { nome, descricao, categoriaId, itens, ativo } = req.body;
  try {
    const grupo = await grupoModel.atualizar(id, { nome, descricao, categoriaId, ativo });
    if (!grupo) return res.status(404).json({ mensagem: 'Grupo não encontrado.' });
    if (Array.isArray(itens)) {
      await grupoModel.atualizarItens(id, itens);
    }
    const grupoAtualizado = await grupoModel.buscarPorId(id);
    res.json({ mensagem: 'Grupo atualizado com sucesso!', grupo: grupoAtualizado });
  } catch (erro) {
    console.error('Erro ao atualizar grupo:', erro);
    res.status(500).json({ mensagem: 'Erro ao atualizar grupo.' });
  }
}

async function excluir(req, res) {
  try {
    const grupo = await grupoModel.excluir(req.params.id);
    if (!grupo) return res.status(404).json({ mensagem: 'Grupo não encontrado.' });
    res.json({ mensagem: 'Grupo excluído com sucesso!' });
  } catch (erro) {
    console.error('Erro ao excluir grupo:', erro);
    res.status(500).json({ mensagem: 'Erro ao excluir grupo.' });
  }
}

async function listarCatalogo(req, res) {
  try {
    const grupos = await grupoModel.listarParaCatalogo(req.query.categoriaId || null);
    res.json(grupos);
  } catch (erro) {
    console.error('Erro ao listar grupos para catálogo:', erro);
    res.status(500).json({ mensagem: 'Erro ao buscar grupos.' });
  }
}

module.exports = { listar, buscarPorId, criar, atualizar, excluir, listarCatalogo };
