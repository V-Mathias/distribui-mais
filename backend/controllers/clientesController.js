// Controller de Clientes — CRUD e importação do Bling
const bcrypt = require('bcryptjs');
const clienteModel = require('../models/clienteModel');
const blingService = require('../services/bling');

// Lista clientes com filtros e paginação
async function listar(req, res) {
  const { pagina = 1, limite = 50, busca = '', tipo = '', ativo } = req.query;

  try {
    const resultado = await clienteModel.listar({
      pagina: parseInt(pagina),
      limite: parseInt(limite),
      busca,
      tipo,
      ativo: ativo === 'true' ? true : ativo === 'false' ? false : null
    });

    res.json(resultado);
  } catch (erro) {
    console.error('Erro ao listar clientes:', erro);
    res.status(500).json({ mensagem: 'Erro ao buscar clientes.' });
  }
}

// Busca cliente por ID
async function buscarPorId(req, res) {
  try {
    const cliente = await clienteModel.buscarPorId(req.params.id);
    if (!cliente) return res.status(404).json({ mensagem: 'Cliente não encontrado.' });
    res.json(cliente);
  } catch (erro) {
    res.status(500).json({ mensagem: 'Erro ao buscar cliente.' });
  }
}

// Cadastra novo cliente manualmente
async function criar(req, res) {
  const { nome, cpfCnpj, email, telefone, tipoCliente, tabelaPrecoId, tabelaPrecoNome, formaPagamento } = req.body;

  if (!nome || !cpfCnpj) {
    return res.status(400).json({ mensagem: 'Nome e CPF/CNPJ são obrigatórios.' });
  }

  try {
    const duplicado = await clienteModel.verificarDuplicata(cpfCnpj);
    if (duplicado) {
      return res.status(409).json({ mensagem: 'CPF/CNPJ já cadastrado no sistema.' });
    }

    // Gera senha temporária
    const senhaTemporaria = clienteModel.gerarSenhaTemporaria();

    const cliente = await clienteModel.criar({
      nome, cpfCnpj, email, telefone, tipoCliente,
      tabelaPrecoId, tabelaPrecoNome, formaPagamento,
      senhaTemporaria
    });

    res.status(201).json({
      mensagem: 'Cliente cadastrado com sucesso!',
      cliente,
      senhaTemporaria // Exibida para o admin enviar via WhatsApp
    });
  } catch (erro) {
    console.error('Erro ao criar cliente:', erro);
    res.status(500).json({ mensagem: 'Erro ao cadastrar cliente.' });
  }
}

// Atualiza dados do cliente
async function atualizar(req, res) {
  const { id } = req.params;
  const { nome, email, telefone, tipoCliente, tabelaPrecoId, tabelaPrecoNome, formaPagamento, formasPagamentoLiberadas, endereco, ativo } = req.body;

  console.log('[Cliente] atualizar — id:', id, '— body recebido:', JSON.stringify(req.body, null, 2));

  try {
    const cliente = await clienteModel.atualizar(id, {
      nome, email, telefone, tipoCliente,
      tabelaPrecoId, tabelaPrecoNome, formaPagamento,
      formasPagamentoLiberadas: formasPagamentoLiberadas !== undefined ? formasPagamentoLiberadas : undefined,
      endereco: endereco !== undefined ? endereco : undefined,
      ativo: ativo !== undefined ? Boolean(ativo) : undefined
    });

    console.log('[Cliente] resultado do banco:', JSON.stringify(cliente, null, 2));

    if (!cliente) return res.status(404).json({ mensagem: 'Cliente não encontrado.' });

    res.json({ mensagem: 'Cliente atualizado com sucesso!', cliente });
  } catch (erro) {
    console.error('Erro ao atualizar cliente:', erro);
    res.status(500).json({ mensagem: 'Erro ao atualizar cliente.' });
  }
}

// Gera nova senha temporária para o cliente
async function gerarNovaSenha(req, res) {
  const { id } = req.params;

  try {
    const senhaTemporaria = clienteModel.gerarSenhaTemporaria();

    await clienteModel.atualizar(id, {
      senhaTemporaria,
      primeiroAcesso: true
    });

    res.json({
      mensagem: 'Nova senha temporária gerada!',
      senhaTemporaria // Admin copia e envia via WhatsApp
    });
  } catch (erro) {
    console.error('Erro ao gerar senha:', erro);
    res.status(500).json({ mensagem: 'Erro ao gerar nova senha.' });
  }
}

// Importa clientes do Bling por tipo de cliente
async function importarDoBling(req, res) {
  const { tipoCliente, tabelaPrecoId, tabelaPrecoNome, formaPagamento } = req.body;

  if (!tipoCliente) {
    return res.status(400).json({ mensagem: 'Tipo de cliente é obrigatório.' });
  }

  try {
    const clientesBling = await blingService.buscarClientes(1, tipoCliente);

    if (!clientesBling || clientesBling.length === 0) {
      return res.json({ mensagem: 'Nenhum cliente encontrado no Bling com esse tipo.', importados: 0 });
    }

    let importados = 0;
    let atualizados = 0;
    const erros = [];

    for (const c of clientesBling) {
      try {
        const cpfCnpj = (c.cpfCnpj || c.numeroDocumento || '').replace(/\D/g, '');
        if (!cpfCnpj) continue;

        const senhaTemporaria = clienteModel.gerarSenhaTemporaria();

        // Verifica se já existe pelo bling_id
        const existente = await clienteModel.buscarPorCpfCnpj(cpfCnpj);

        if (existente) {
          await clienteModel.atualizar(existente.id, {
            blingId: c.id,
            nome: c.nome,
            email: c.email,
            telefone: c.telefone || c.celular,
            tipoCliente: c.tipoCliente || tipoCliente,
            tabelaPrecoId: tabelaPrecoId || null,
            tabelaPrecoNome: tabelaPrecoNome || null,
            formaPagamento: formaPagamento || existente.forma_pagamento
          });
          atualizados++;
        } else {
          await clienteModel.criar({
            blingId: c.id,
            nome: c.nome,
            cpfCnpj,
            email: c.email,
            telefone: c.telefone || c.celular,
            tipoCliente: c.tipoCliente || tipoCliente,
            tabelaPrecoId: tabelaPrecoId || null,
            tabelaPrecoNome: tabelaPrecoNome || null,
            formaPagamento: formaPagamento || null,
            senhaTemporaria
          });
          importados++;
        }
      } catch (e) {
        erros.push({ nome: c.nome, erro: e.message });
      }
    }

    res.json({
      mensagem: `Importação concluída! ${importados} novos, ${atualizados} atualizados.`,
      importados,
      atualizados,
      erros: erros.length > 0 ? erros : undefined
    });
  } catch (erro) {
    console.error('Erro ao importar clientes do Bling:', erro);
    res.status(500).json({ mensagem: `Erro ao importar do Bling: ${erro.message}` });
  }
}

// Busca tipos de clientes disponíveis no Bling
async function buscarTiposDoBling(req, res) {
  try {
    const tipos = await blingService.buscarTiposDeCliente();
    res.json({ tipos });
  } catch (erro) {
    res.status(500).json({ mensagem: `Erro ao buscar tipos: ${erro.message}` });
  }
}

// Ativa ou desativa cliente
async function alternarStatus(req, res) {
  const { id } = req.params;
  const { ativo } = req.body;

  try {
    const cliente = await clienteModel.atualizar(id, { ativo: Boolean(ativo) });
    if (!cliente) return res.status(404).json({ mensagem: 'Cliente não encontrado.' });

    const status = cliente.ativo ? 'ativado' : 'desativado';
    res.json({ mensagem: `Cliente ${status} com sucesso!`, cliente });
  } catch (erro) {
    res.status(500).json({ mensagem: 'Erro ao alterar status do cliente.' });
  }
}

module.exports = {
  listar,
  buscarPorId,
  criar,
  atualizar,
  gerarNovaSenha,
  importarDoBling,
  buscarTiposDoBling,
  alternarStatus
};
