// Controller de Clientes — CRUD e importação do Bling
const bcrypt = require('bcryptjs');
const db = require('../database');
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

// ─── Importação de clientes do Bling em background ──────────────────────────
let importacaoClientesEmAndamento = false;
let importacaoClientesStatus = null;

async function _executarImportacaoClientes() {
  try {
    const todosClientes = [];
    let pagina = 1;
    while (true) {
      const lote = await blingService.buscarClientes(pagina);
      if (!lote || lote.length === 0) break;
      todosClientes.push(...lote);
      if (lote.length < 100) break;
      pagina++;
      await new Promise(r => setTimeout(r, 500));
    }

    importacaoClientesStatus.total = todosClientes.length;
    console.log(`[ImportClientes] ${todosClientes.length} cliente(s) no Bling.`);

    let importados = 0, atualizados = 0;
    const erros = [];

    for (let i = 0; i < todosClientes.length; i++) {
      const c = todosClientes[i];
      try {
        const cpfCnpj = (c.cpfCnpj || c.numeroDocumento || '').replace(/\D/g, '');
        if (!cpfCnpj) { importacaoClientesStatus.processados = i + 1; continue; }

        const existente = await clienteModel.buscarPorCpfCnpj(cpfCnpj);
        if (existente) {
          const updates = { blingId: c.id, nome: c.nome };
          if (c.email) updates.email = c.email;
          if (c.telefone || c.celular) updates.telefone = c.telefone || c.celular;
          if (c.tipoCliente) updates.tipoCliente = c.tipoCliente;
          await clienteModel.atualizar(existente.id, updates);
          atualizados++;
        } else {
          await clienteModel.criar({
            blingId: c.id,
            nome: c.nome,
            cpfCnpj,
            email: c.email || null,
            telefone: c.telefone || c.celular || null,
            tipoCliente: c.tipoCliente || null,
            senhaTemporaria: clienteModel.gerarSenhaTemporaria()
          });
          importados++;
        }
      } catch (e) {
        erros.push({ nome: c.nome, erro: e.message });
      }
      importacaoClientesStatus.processados = i + 1;
    }

    importacaoClientesStatus = {
      status: 'concluida',
      iniciada: importacaoClientesStatus.iniciada,
      concluida: new Date().toISOString(),
      total: todosClientes.length,
      processados: todosClientes.length,
      importados,
      atualizados,
      erros: erros.length > 0 ? erros : undefined
    };
    console.log(`[ImportClientes] Concluída: ${importados} novos, ${atualizados} atualizados.`);
  } catch (erro) {
    console.error('[ImportClientes] Erro:', erro.message);
    importacaoClientesStatus = { status: 'erro', erro: erro.message, concluida: new Date().toISOString() };
  } finally {
    importacaoClientesEmAndamento = false;
  }
}

async function importarDoBling(req, res) {
  if (importacaoClientesEmAndamento) {
    return res.json({ mensagem: 'Importação já em andamento. Aguarde.', status: 'em_andamento', ...importacaoClientesStatus });
  }
  importacaoClientesEmAndamento = true;
  importacaoClientesStatus = { status: 'em_andamento', iniciada: new Date().toISOString(), processados: 0, total: 0 };
  _executarImportacaoClientes();
  res.json({ mensagem: 'Importação iniciada!', status: 'iniciada' });
}

async function statusImportacaoClientes(req, res) {
  res.json(importacaoClientesStatus || { status: 'nunca_executada' });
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

// Retorna o endereço do cliente logado — verifica banco primeiro, cai no Bling se vazio
async function buscarEnderecoBling(req, res) {
  try {
    const { rows } = await db.query(
      `SELECT bling_id, endereco_logradouro, endereco_numero, endereco_complemento,
              endereco_bairro, endereco_cidade, endereco_estado, endereco_cep
       FROM clientes WHERE id = $1`,
      [req.usuario.id]
    );
    const row = rows[0];
    if (!row) return res.status(404).json({ mensagem: 'Cliente não encontrado.' });

    // Endereço já importado do banco — usa direto
    if (row.endereco_logradouro || row.endereco_cep) {
      return res.json({
        logradouro:  row.endereco_logradouro  || '',
        numero:      row.endereco_numero      || '',
        complemento: row.endereco_complemento || '',
        bairro:      row.endereco_bairro      || '',
        cidade:      row.endereco_cidade      || '',
        estado:      row.endereco_estado      || '',
        cep:         row.endereco_cep         || ''
      });
    }

    // Fallback: busca ao vivo no Bling
    const blingId = row.bling_id;
    if (!blingId) return res.status(404).json({ mensagem: 'Cliente sem vínculo com o Bling.' });

    const endereco = await blingService.buscarContatoPorId(blingId);
    if (!endereco) return res.status(404).json({ mensagem: 'Endereço não encontrado no Bling.' });

    res.json(endereco);
  } catch (erro) {
    console.error('Erro ao buscar endereço:', erro);
    res.status(500).json({ mensagem: 'Erro ao buscar endereço.' });
  }
}

// ─── Importação de endereços do Bling em background ──────────────────────────
let importacaoEnderecoEmAndamento = false;
let importacaoEnderecoStatus = null;

async function _executarImportacaoEnderecos() {
  if (importacaoEnderecoEmAndamento) return;
  importacaoEnderecoEmAndamento = true;
  importacaoEnderecoStatus = { iniciada: new Date().toISOString(), status: 'em_andamento', processados: 0, total: 0 };
  console.log('[ImportEnd] Iniciando importação de endereços...');

  try {
    const { rows: clientes } = await db.query(
      'SELECT id, nome, bling_id FROM clientes WHERE bling_id IS NOT NULL ORDER BY nome'
    );

    importacaoEnderecoStatus.total = clientes.length;
    console.log(`[ImportEnd] ${clientes.length} cliente(s) com vínculo Bling.`);

    let atualizados = 0;
    const erros = [];

    for (let i = 0; i < clientes.length; i++) {
      const c = clientes[i];
      try {
        const end = await blingService.buscarContatoPorId(c.bling_id);
        if (end) {
          await db.query(
            `UPDATE clientes SET
               endereco_logradouro  = $1, endereco_numero     = $2,
               endereco_complemento = $3, endereco_bairro     = $4,
               endereco_cidade      = $5, endereco_estado     = $6,
               endereco_cep         = $7
             WHERE id = $8`,
            [
              end.logradouro  || null, end.numero      || null,
              end.complemento || null, end.bairro      || null,
              end.cidade      || null, end.estado      || null,
              end.cep         || null, c.id
            ]
          );
          atualizados++;
        }
      } catch (e) {
        erros.push({ nome: c.nome, erro: e.message });
      }
      importacaoEnderecoStatus.processados = i + 1;
      if (i < clientes.length - 1) await new Promise(r => setTimeout(r, 500));
    }

    importacaoEnderecoStatus = {
      status: 'concluida',
      iniciada: importacaoEnderecoStatus.iniciada,
      concluida: new Date().toISOString(),
      total: clientes.length,
      atualizados,
      erros: erros.length > 0 ? erros : undefined
    };
    console.log(`[ImportEnd] Concluída: ${atualizados}/${clientes.length} endereços importados.`);
  } catch (erro) {
    console.error('[ImportEnd] Erro:', erro.message);
    importacaoEnderecoStatus = { status: 'erro', erro: erro.message, concluida: new Date().toISOString() };
  } finally {
    importacaoEnderecoEmAndamento = false;
  }
}

async function importarEnderecos(req, res) {
  if (importacaoEnderecoEmAndamento) {
    return res.json({ mensagem: 'Importação já em andamento. Aguarde.', status: 'em_andamento', ...importacaoEnderecoStatus });
  }
  _executarImportacaoEnderecos();
  res.json({ mensagem: 'Importação iniciada! Rodando em background.', status: 'iniciada' });
}

async function statusImportacaoEnderecos(req, res) {
  res.json(importacaoEnderecoStatus || { status: 'nunca_executada' });
}

module.exports = {
  listar,
  buscarPorId,
  criar,
  atualizar,
  gerarNovaSenha,
  importarDoBling,
  statusImportacaoClientes,
  buscarTiposDoBling,
  alternarStatus,
  buscarEnderecoBling,
  importarEnderecos,
  statusImportacaoEnderecos
};
