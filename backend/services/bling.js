// Serviço de integração com a API V3 do Bling
// Centraliza todas as chamadas à API do Bling
const axios = require('axios');
const fs = require('fs');
const path = require('path');

const BASE_URL = process.env.BLING_BASE_URL || 'https://api.bling.com.br/Api/v3';
const ENV_PATH = path.resolve(__dirname, '../.env');

// Salva novos tokens no .env e atualiza process.env em memória
function salvarTokensNoEnv(accessToken, refreshToken) {
  try {
    let conteudo = fs.readFileSync(ENV_PATH, 'utf8');
    conteudo = conteudo.replace(/^BLING_ACCESS_TOKEN=.*/m,  `BLING_ACCESS_TOKEN=${accessToken}`);
    conteudo = conteudo.replace(/^BLING_REFRESH_TOKEN=.*/m, `BLING_REFRESH_TOKEN=${refreshToken}`);
    fs.writeFileSync(ENV_PATH, conteudo, 'utf8');
  } catch (e) {
    console.error('[Bling] Não foi possível salvar tokens no .env:', e.message);
  }
  process.env.BLING_ACCESS_TOKEN  = accessToken;
  process.env.BLING_REFRESH_TOKEN = refreshToken;
  console.log('[Bling] Tokens renovados e salvos no .env');
}

// Renova o access token usando o refresh token salvo no .env
async function renovarToken() {
  const refreshToken = process.env.BLING_REFRESH_TOKEN;
  if (!refreshToken) throw new Error('BLING_REFRESH_TOKEN não configurado no .env');

  const credenciais = Buffer.from(
    `${process.env.BLING_CLIENT_ID}:${process.env.BLING_CLIENT_SECRET}`
  ).toString('base64');

  const resposta = await axios.post(
    'https://api.bling.com.br/Api/v3/oauth/token',
    new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken }).toString(),
    {
      headers: {
        'Authorization': `Basic ${credenciais}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      }
    }
  );

  const { access_token, refresh_token } = resposta.data;
  salvarTokensNoEnv(access_token, refresh_token);
  return access_token;
}

// Cria instância do axios com interceptor de renovação automática em 401
function criarCliente(accessToken) {
  const instancia = axios.create({
    baseURL: BASE_URL,
    headers: {
      'Authorization': `Bearer ${accessToken || process.env.BLING_ACCESS_TOKEN}`,
      'Content-Type': 'application/json',
      'Accept': 'application/json'
    },
    timeout: 30000
  });

  instancia.interceptors.response.use(
    res => res,
    async erro => {
      const config = erro.config;

      // Retry automático em rate limit com backoff exponencial: 2s → 4s → 8s
      if (erro.response?.status === 429) {
        config._retries429 = (config._retries429 || 0) + 1;
        if (config._retries429 <= 3) {
          const espera = 2000 * Math.pow(2, config._retries429 - 1);
          console.warn(`[Bling] Rate limit — aguardando ${espera / 1000}s (tentativa ${config._retries429}/3)...`);
          await new Promise(resolve => setTimeout(resolve, espera));
          return instancia(config);
        }
      }

      if (erro.response?.status === 401 && !config._retry) {
        config._retry = true;
        try {
          const novoToken = await renovarToken();
          config.headers['Authorization'] = `Bearer ${novoToken}`;
          return instancia(config);
        } catch (erroRenovacao) {
          return Promise.reject(erroRenovacao);
        }
      }

      return Promise.reject(erro);
    }
  );

  return instancia;
}

// Envia alerta pelo WhatsApp via Evolution API
async function enviarAlertaWhatsApp(mensagem) {
  const url      = process.env.EVOLUTION_API_URL;
  const apiKey   = process.env.EVOLUTION_API_KEY;
  const instancia = process.env.EVOLUTION_INSTANCE;
  const numero   = process.env.ALERTA_WHATSAPP_NUMERO;

  if (!url || !apiKey || !instancia || !numero) {
    console.warn('[Bling] Alerta WhatsApp não configurado (EVOLUTION_API_URL/KEY/INSTANCE/ALERTA_WHATSAPP_NUMERO).');
    return;
  }

  try {
    await axios.post(
      `${url}/message/sendText/${instancia}`,
      { number: numero, text: mensagem },
      { headers: { apikey: apiKey }, timeout: 10000 }
    );
    console.log('[Bling] Alerta WhatsApp enviado para', numero);
  } catch (e) {
    console.error('[Bling] Falha ao enviar alerta WhatsApp:', e.message);
  }
}

// Agenda renovação proativa — chame agendarRenovacaoProativa() no server.js
// Renova a cada 4h. Em falha, tenta a cada 30min e envia alertas WhatsApp:
//   2ª falha (~1h sem token) → aviso
//   6ª falha (~3h sem token) → urgência
function agendarRenovacaoProativa(intervaloMs = 4 * 60 * 60 * 1000, falhasConsecutivas = 0) {
  setTimeout(async () => {
    console.log('[Bling] Iniciando renovação proativa do token...');
    try {
      await renovarToken();
      if (falhasConsecutivas >= 2) {
        await enviarAlertaWhatsApp(
          '✅ *Rei do Kit — Bling*\n\nToken renovado com sucesso! O sistema voltou ao normal.'
        );
      }
      agendarRenovacaoProativa(4 * 60 * 60 * 1000, 0);
    } catch (erro) {
      const novasFalhas = falhasConsecutivas + 1;
      console.error(`[Bling] Falha na renovação automática do token (${novasFalhas}x): ${erro.message}`);

      if (novasFalhas === 2) {
        await enviarAlertaWhatsApp(
          '⚠️ *Rei do Kit — Bling*\n\n' +
          'O token do Bling falhou 2x seguidas (~1h).\n\n' +
          'Execute no seu computador:\n' +
          '`node gerar-token-reidokit.js`\n\n' +
          '_Se não resolver, pedidos novos não irão para o Bling._'
        );
      } else if (novasFalhas === 6) {
        await enviarAlertaWhatsApp(
          '🚨 *URGENTE — Rei do Kit*\n\n' +
          'Token do Bling expirado há ~3h.\n' +
          'Pedidos NÃO estão sendo enviados ao Bling!\n\n' +
          'Execute AGORA no seu computador:\n' +
          '`node gerar-token-reidokit.js`'
        );
      }

      console.log(`[Bling] Nova tentativa em 30 minutos...`);
      agendarRenovacaoProativa(30 * 60 * 1000, novasFalhas);
    }
  }, intervaloMs);
}

// Trata erros da API do Bling com mensagens em português
function tratarErroBling(erro) {
  if (erro.response) {
    const status = erro.response.status;
    const dados = erro.response.data;

    if (status === 401) {
      throw new Error('Token do Bling inválido ou expirado. Verifique as credenciais no .env');
    }
    if (status === 403) {
      throw new Error('Sem permissão para acessar este recurso no Bling.');
    }
    if (status === 404) {
      throw new Error('Recurso não encontrado no Bling.');
    }
    if (status === 422) {
      const msg = dados?.error?.message || dados?.message || 'Dados inválidos enviados ao Bling.';
      throw new Error(`Bling rejeitou a requisição: ${msg}`);
    }
    if (status === 429) {
      throw new Error('Limite de requisições do Bling atingido. Aguarde um momento.');
    }

    const msg = dados?.error?.message || dados?.message || `Erro ${status} na API do Bling.`;
    throw new Error(msg);
  }

  if (erro.code === 'ECONNABORTED') {
    throw new Error('Tempo de conexão com o Bling esgotado. Tente novamente.');
  }

  throw new Error(`Erro de comunicação com o Bling: ${erro.message}`);
}

// Busca todos os produtos do Bling com paginação
async function buscarProdutos(pagina = 1) {
  try {
    const cliente = criarCliente();
    const resposta = await cliente.get('/produtos', {
      params: {
        pagina,
        limite: 100,
        situacao: 'A' // apenas ativos
      }
    });
    return resposta.data;
  } catch (erro) {
    tratarErroBling(erro);
  }
}

// Busca todos os produtos com paginação automática
async function buscarTodosProdutos() {
  const todosProdutos = [];
  let pagina = 1;
  let continuar = true;

  while (continuar) {
    const dados = await buscarProdutos(pagina);
    const produtos = dados?.data || [];

    todosProdutos.push(...produtos);

    if (produtos.length < 100) {
      continuar = false;
    } else {
      pagina++;
      await new Promise(resolve => setTimeout(resolve, 500));
    }
  }

  return todosProdutos;
}

// Busca um produto específico pelo ID
async function buscarProdutoPorId(blingId) {
  try {
    const cliente = criarCliente();
    const resposta = await cliente.get(`/produtos/${blingId}`);
    return resposta.data?.data;
  } catch (erro) {
    tratarErroBling(erro);
  }
}

// Busca tabelas de preço do Bling
async function buscarTabelasDePreco() {
  try {
    const cliente = criarCliente();
    const resposta = await cliente.get('/tabelasDePreco', {
      params: { limite: 100 }
    });
    return resposta.data?.data || [];
  } catch (erro) {
    tratarErroBling(erro);
  }
}

// Busca o preço de um produto em uma tabela específica
async function buscarPrecoPorTabela(blingProdutoId, tabelaId) {
  try {
    const cliente = criarCliente();
    const resposta = await cliente.get(`/tabelasDePreco/${tabelaId}/produtos`, {
      params: { idProduto: blingProdutoId }
    });
    const itens = resposta.data?.data?.itens || [];
    const item = itens.find(i => i.produto?.id == blingProdutoId);
    return item?.preco || null;
  } catch (erro) {
    // Retorna null se não encontrar preço na tabela específica
    return null;
  }
}

// Busca clientes do Bling com paginação e filtro por tipo
async function buscarClientes(pagina = 1, tipoCliente = null) {
  try {
    const cliente = criarCliente();
    const params = { pagina, limite: 100, situacao: 'A' };

    if (tipoCliente) {
      params.tipoCliente = tipoCliente;
    }

    const resposta = await cliente.get('/contatos', { params });
    return resposta.data?.data || [];
  } catch (erro) {
    tratarErroBling(erro);
  }
}

// Busca todos os tipos de cliente disponíveis no Bling
async function buscarTiposDeCliente() {
  try {
    const cliente = criarCliente();
    // Busca a lista de contatos para extrair tipos únicos
    const resposta = await cliente.get('/contatos', {
      params: { limite: 100, situacao: 'A' }
    });
    const contatos = resposta.data?.data || [];

    // Extrai tipos únicos de clientes
    const tipos = [...new Set(
      contatos
        .map(c => c.tipoCliente || c.tipo)
        .filter(Boolean)
    )];

    return tipos;
  } catch (erro) {
    tratarErroBling(erro);
  }
}

// Busca formas de pagamento do Bling
async function buscarFormasPagamento() {
  try {
    const cliente = criarCliente();
    const resposta = await cliente.get('/formas-pagamentos', {
      params: { limite: 100, situacao: 'A' }
    });
    return resposta.data?.data || [];
  } catch (erro) {
    tratarErroBling(erro);
  }
}

// Busca categorias de produtos do Bling
async function buscarCategorias() {
  try {
    const cliente = criarCliente();
    const resposta = await cliente.get('/categorias/produtos', {
      params: { limite: 100 }
    });
    return resposta.data?.data || [];
  } catch (erro) {
    tratarErroBling(erro);
  }
}

// Retorna a data atual no fuso de Brasília (UTC-3) no formato YYYY-MM-DD
function getDataBrasilia() {
  const now = new Date();
  now.setHours(now.getHours() - 3);
  return now.toISOString().split('T')[0];
}

// Cria um pedido de venda no Bling
// Endpoint: POST https://www.bling.com.br/Api/v3/pedidos/vendas
async function criarPedido(dadosPedido) {
  try {
    const cliente = criarCliente();

    const payload = {
      numero: dadosPedido.numero || undefined,
      data: getDataBrasilia(),
      contato: {
        id: dadosPedido.blingClienteId,
        nome: dadosPedido.nomeCliente,
        tipoPessoa: dadosPedido.tipoPessoa || 'F'
      },
      itens: dadosPedido.itens.map(item => ({
        produto: { id: item.blingProdutoId },
        quantidade: item.quantidade,
        valor: item.precoUnitario,
        desconto: { valor: 0, unidade: 'PERCENTUAL' }
      })),
      parcelas: montarParcelas(
        dadosPedido.formaPagamento,
        dadosPedido.total
      ),
      // Desconto real da forma de pagamento (ex: 5 = 5%)
      desconto: {
        valor: dadosPedido.descontoPercentual || 0,
        unidade: 'PERCENTUAL'
      },
      observacoes: dadosPedido.observacoes || ''
    };

    if (dadosPedido.tabelaPrecoId) {
      payload.tabelaDePreco = { id: dadosPedido.tabelaPrecoId };
    }

    // Alguns planos do Bling exigem o campo loja
    if (dadosPedido.lojaId || process.env.BLING_LOJA_ID) {
      payload.loja = { id: dadosPedido.lojaId || Number(process.env.BLING_LOJA_ID) };
    }

    console.log('[Bling] POST /pedidos/vendas — payload:', JSON.stringify(payload, null, 2));

    const resposta = await cliente.post('/pedidos/vendas', payload);

    console.log('[Bling] Resposta — status:', resposta.status, '— body:', JSON.stringify(resposta.data, null, 2));

    return resposta.data?.data;
  } catch (erro) {
    if (erro.response) {
      console.error('[Bling] Erro na resposta — status:', erro.response.status, '— body:', JSON.stringify(erro.response.data, null, 2));
    }
    tratarErroBling(erro);
  }
}

// Monta estrutura de parcelas conforme forma de pagamento
// A data é gerada no momento da chamada (hoje = data do pedido)
function montarParcelas(formaPagamento, total) {
  const addDias = (dias) => {
    const d = new Date();
    d.setHours(d.getHours() - 3);
    d.setDate(d.getDate() + dias);
    return d.toISOString().split('T')[0];
  };

  const valor = parseFloat(total.toFixed(2));

  const parcelas = {
    'a_vista':            [{ dataVencimento: addDias(0),  valor }],
    'antecipado_7':       [{ dataVencimento: addDias(7),  valor }],
    'antecipado_14':      [{ dataVencimento: addDias(14), valor }],
    'prazo_21':           [{ dataVencimento: addDias(21), valor }],
    'prazo_28':           [{ dataVencimento: addDias(28), valor }],
    'fechamento_30':      [{ dataVencimento: addDias(30), valor }],
    'condicoes_especiais':[{ dataVencimento: addDias(30), valor }]
  };

  return parcelas[formaPagamento] || [{ dataVencimento: addDias(0), valor }];
}

// Normaliza os campos de endereço de um objeto contato da API V3 do Bling.
// A API V3 retorna endereco como objeto com sub-objetos { geral: {...}, cobranca: {...} }.
// Versões mais antigas podem retornar como string ou objeto plano.
function _normalizarEnderecoContato(contato) {
  let logradouro = '', numero = '', complemento = '', bairro = '', cidade = '', estado = '', cep = '';
  const end = contato.endereco;

  if (end && typeof end === 'object') {
    // Bling V3: { geral: { endereco, numero, cep, bairro, municipio, uf, complemento } }
    const src = (end.geral && typeof end.geral === 'object') ? end.geral : end;
    logradouro  = src.endereco    || src.logradouro || '';
    numero      = src.numero      || '';
    complemento = src.complemento || '';
    bairro      = src.bairro      || '';
    cidade      = src.municipio   || src.cidade     || '';
    estado      = src.uf          || src.estado     || '';
    cep         = src.cep         || '';
  } else if (typeof end === 'string') {
    logradouro  = end;
    numero      = contato.numero      || '';
    complemento = contato.complemento || '';
    bairro      = contato.bairro      || '';
    cidade      = contato.municipio   || '';
    estado      = contato.uf          || '';
    cep         = contato.cep         || '';
  }

  if (!logradouro && !cep) return null;
  return { logradouro, numero, complemento, bairro, cidade, estado, cep };
}

// Busca contato do Bling pelo ID e retorna os campos de endereço normalizados
async function buscarContatoPorId(blingId) {
  try {
    const cliente = criarCliente();
    const resposta = await cliente.get(`/contatos/${blingId}`);
    const contato = resposta.data?.data;
    if (!contato) return null;
    return _normalizarEnderecoContato(contato);
  } catch (erro) {
    return null;
  }
}

// Alias mantido para compatibilidade com código existente
async function buscarEnderecoPorBlingId(blingId) {
  return buscarContatoPorId(blingId);
}

module.exports = {
  renovarToken,
  agendarRenovacaoProativa,
  buscarProdutos,
  buscarTodosProdutos,
  buscarProdutoPorId,
  buscarTabelasDePreco,
  buscarPrecoPorTabela,
  buscarClientes,
  buscarTiposDeCliente,
  buscarFormasPagamento,
  buscarCategorias,
  buscarContatoPorId,
  buscarEnderecoPorBlingId,
  criarPedido
};
