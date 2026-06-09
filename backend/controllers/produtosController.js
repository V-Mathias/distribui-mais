// Controller de Produtos — sincronização, CRUD e fotos
const path = require('path');
const fs = require('fs');
const axios = require('axios');
const sharp = require('sharp');
const produtoModel = require('../models/produtoModel');
const categoriaModel = require('../models/categoriaModel');
const blingService = require('../services/bling');

// Lista produtos com fotos (para catálogo e admin)
async function listar(req, res) {
  const { pagina = 1, limite = 50, busca = '', ativo, categoriaId } = req.query;
  const isCliente = req.usuario?.tipo === 'cliente';

  try {
    const resultado = await produtoModel.listar({
      pagina: parseInt(pagina),
      limite: parseInt(limite),
      busca,
      ativo: ativo === 'false' ? false : true,
      categoriaId: categoriaId || null,
      somenteComCategoria: isCliente,
      excluirGrupos: isCliente
    });

    res.json(resultado);
  } catch (erro) {
    console.error('Erro ao listar produtos:', erro);
    res.status(500).json({ mensagem: 'Erro ao buscar produtos.' });
  }
}

// Busca produto por ID
async function buscarPorId(req, res) {
  try {
    const produto = await produtoModel.buscarPorId(req.params.id);
    if (!produto) return res.status(404).json({ mensagem: 'Produto não encontrado.' });
    res.json(produto);
  } catch (erro) {
    res.status(500).json({ mensagem: 'Erro ao buscar produto.' });
  }
}

// Edita nome, descrição e preço de um produto
async function atualizar(req, res) {
  const { id } = req.params;
  const { nome, descricao, precoBase, ativo } = req.body;

  try {
    const produto = await produtoModel.atualizar(id, {
      nome, descricao,
      precoBase: precoBase !== undefined ? parseFloat(precoBase) : undefined,
      ativo: ativo !== undefined ? Boolean(ativo) : undefined
    });

    if (!produto) return res.status(404).json({ mensagem: 'Produto não encontrado.' });

    res.json({ mensagem: 'Produto atualizado com sucesso!', produto });
  } catch (erro) {
    console.error('Erro ao atualizar produto:', erro);
    res.status(500).json({ mensagem: 'Erro ao atualizar produto.' });
  }
}

// Infere a categoria de um produto pelo nome, priorizando matches mais específicos (termo mais longo)
// Categorias têm formato "01 - Activia" — extrai apenas a parte após " - " para comparar
function inferirCategoria(nomeProduto, categorias) {
  if (!categorias.length) return null;
  const nome = nomeProduto.toLowerCase();

  const matches = categorias
    .map(c => {
      const separador = c.nome.indexOf(' - ');
      const termo = separador !== -1 ? c.nome.slice(separador + 3) : c.nome;
      return { ...c, termo };
    })
    .filter(c => nome.includes(c.termo.toLowerCase()));

  if (!matches.length) return null;

  // Termo mais longo = categoria mais específica
  matches.sort((a, b) => b.termo.length - a.termo.length);
  return matches[0].id;
}

// Baixa a imagem principal de um produto do Bling e salva em uploads/produtos/
// Pula o download se o arquivo já existir no disco
async function baixarFotoBling(blingId, imageUrl, uploadDir) {
  const filename = `${blingId}.jpg`;
  const destPath = path.join(uploadDir, filename);

  if (fs.existsSync(destPath)) {
    return { fotoUrl: `/uploads/produtos/${filename}`, baixada: false };
  }

  const resposta = await axios.get(imageUrl, {
    responseType: 'arraybuffer',
    timeout: 15000,
    headers: { 'User-Agent': 'distribui-mais/1.0' }
  });

  const buffer = Buffer.from(resposta.data);
  const meta = await sharp(buffer).metadata();

  if (meta.format === 'jpeg' && meta.width <= 800 && meta.height <= 800) {
    // Imagem já pequena o suficiente — copia bytes originais sem re-encoding JPEG
    fs.writeFileSync(destPath, buffer);
  } else {
    await sharp(buffer)
      .resize(800, 800, { fit: 'cover', position: 'center', withoutEnlargement: true })
      .jpeg({ quality: 85 })
      .toFile(destPath);
  }

  return { fotoUrl: `/uploads/produtos/${filename}`, baixada: true };
}

// Estado global da sincronização em andamento
let syncEmAndamento = false;
let syncStatus = null;

const aguardar = ms => new Promise(r => setTimeout(r, ms));

// Sincroniza categorias do Bling internamente (sem resposta HTTP)
async function _sincronizarCategorias() {
  const db = require('../database');
  const categorias = await blingService.buscarCategorias();
  if (!categorias?.length) return [];

  const blingIds = categorias.map(c => c.id);
  await db.query(
    'UPDATE produtos SET categoria_id = NULL WHERE categoria_id IN (SELECT id FROM categorias WHERE bling_id <> ALL($1))',
    [blingIds]
  );
  await db.query('DELETE FROM categorias WHERE bling_id <> ALL($1)', [blingIds]);

  for (const c of categorias) {
    await categoriaModel.upsert({
      blingId: c.id,
      nome: c.descricao || c.nome || 'Sem nome',
      categoriaPai: c.categoriaPai?.id || null
    });
  }
  console.log(`[Sync] Categorias: ${categorias.length} sincronizadas.`);
  return categorias;
}

// Executa a sync completa em background — não bloqueia o HTTP
async function _executarSyncProdutos() {
  if (syncEmAndamento) return;
  syncEmAndamento = true;
  syncStatus = { iniciada: new Date().toISOString(), status: 'em_andamento' };
  console.log('[Sync] Iniciando sincronização completa (categorias + produtos)...');

  const db = require('../database');

  try {
    // Garante coluna de rastreio da URL da imagem no Bling (migração segura)
    await db.query('ALTER TABLE produtos ADD COLUMN IF NOT EXISTS bling_foto_link TEXT');

    // 1. Sincroniza categorias primeiro
    await _sincronizarCategorias();

    // 2. Busca lista de produtos do Bling
    const produtos = await blingService.buscarTodosProdutos();

    const uploadDir = path.join(process.env.UPLOAD_PATH || './uploads', 'produtos');
    if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

    let sincronizados = 0;
    let fotosDownload = 0;
    const erros = [];

    // A lista do Bling já retorna imagemURL — imagens sem chamar detalhe por produto.
    // Refresh diário: pula se o arquivo já foi baixado hoje (mtime = hoje).
    // Categorias: chama detalhe só se dados mudaram ou produto sem categoria há >20h.
    const hoje = new Date().toDateString();
    const LOTE_IMG = 10; // S3 sem rate limit do Bling
    const LOTE_API = 3;
    const DELAY_API = 1200;

    // Fase 1: download de imagens em paralelo (sem chamar detalhe)
    const produtosComImagem = produtos.filter(p => p.imagemURL);
    for (let i = 0; i < produtosComImagem.length; i += LOTE_IMG) {
      const lote = produtosComImagem.slice(i, i + LOTE_IMG);
      await Promise.allSettled(lote.map(async p => {
        try {
          const filename = `${p.id}.jpg`;
          const destPath = path.join(uploadDir, filename);
          const baixadoHoje = fs.existsSync(destPath) &&
            new Date(fs.statSync(destPath).mtime).toDateString() === hoje;
          if (!baixadoHoje) {
            const resultado = await baixarFotoBling(p.id, p.imagemURL, uploadDir, true);
            if (resultado.baixada) fotosDownload++;
          }
        } catch {}
      }));
    }

    // Fase 2: sincronização de dados e categorias
    const processarProduto = async (p) => {
      const existente = await produtoModel.buscarPorBlingId(p.id);

      let categoriaId = null;
      try {
        const detalhe = await blingService.buscarProdutoPorId(p.id);
        if (detalhe?.categoria?.id) {
          const cat = await categoriaModel.buscarPorBlingId(detalhe.categoria.id);
          if (cat) categoriaId = cat.id;
        }
      } catch (erroDetalhe) {
        categoriaId = existente?.categoria_id ?? null;
        console.warn(`[Sync] Detalhe não obtido para "${p.nome}":`, erroDetalhe.message);
      }

      const fotoUrl = p.imagemURL ? `/uploads/produtos/${p.id}.jpg` : null;

      await produtoModel.upsert({
        blingId: p.id,
        nome: p.nome,
        descricao: p.descricaoComplementar || p.descricao || p.descricaoCurta || '',
        codigo: p.codigo,
        precoBase: parseFloat(p.preco) || 0,
        fotoUrl,
        categoriaId
      });
    };

    for (let i = 0; i < produtos.length; i += LOTE_API) {
      const lote = produtos.slice(i, i + LOTE_API);
      const resultados = await Promise.allSettled(lote.map(p => processarProduto(p)));

      for (const r of resultados) {
        if (r.status === 'fulfilled') {
          sincronizados++;
        } else {
          erros.push({ erro: r.reason?.message || 'Erro desconhecido' });
        }
      }

      if (i + LOTE_API < produtos.length) await aguardar(DELAY_API);
    }

    await require('../database').query(
      `UPDATE configuracoes SET valor = $1 WHERE chave = 'bling_ultima_sync_produtos'`,
      [new Date().toISOString()]
    );

    syncStatus = {
      status: 'concluida',
      iniciada: syncStatus.iniciada,
      concluida: new Date().toISOString(),
      sincronizados,
      fotosDownload,
      erros: erros.length > 0 ? erros : undefined
    };
    console.log(`[Sync] Concluída: ${sincronizados} produtos, ${fotosDownload} fotos.`);
  } catch (erro) {
    console.error('[Sync] Erro na sincronização:', erro.message);
    syncStatus = { status: 'erro', erro: erro.message, concluida: new Date().toISOString() };
  } finally {
    syncEmAndamento = false;
  }
}

// Inicia a sync em background e responde imediatamente
async function sincronizarDoBling(req, res) {
  if (syncEmAndamento) {
    return res.json({ mensagem: 'Sincronização já em andamento. Aguarde.', status: 'em_andamento' });
  }
  _executarSyncProdutos(); // dispara sem await
  res.json({ mensagem: 'Sincronização iniciada! O processo roda em background — consulte os logs ou aguarde alguns minutos.', status: 'iniciada' });
}

// Retorna o status da última (ou atual) sincronização de produtos
async function statusSync(req, res) {
  res.json(syncStatus || { status: 'nunca_executada' });
}

// Estado da sync de imagens
let syncImagensEmAndamento = false;
let syncImagensStatus = null;

async function _executarSyncImagens() {
  if (syncImagensEmAndamento) return;
  syncImagensEmAndamento = true;
  syncImagensStatus = { iniciada: new Date().toISOString(), status: 'em_andamento' };
  console.log('[Sync Imagens] Sincronização de imagens iniciada em background...');

  const db = require('../database');

  try {
    const uploadDir = path.join(process.env.UPLOAD_PATH || './uploads', 'produtos');
    if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

    // Produtos sem imagem local
    const { rows: produtos } = await db.query(
      'SELECT bling_id, nome FROM produtos WHERE bling_id IS NOT NULL AND foto_url IS NULL ORDER BY nome'
    );

    console.log(`[Sync Imagens] ${produtos.length} produto(s) sem imagem.`);

    let baixadas = 0;
    let puladas = 0;
    const erros = [];

    for (let i = 0; i < produtos.length; i++) {
      const p = produtos[i];
      try {
        const detalhe = await blingService.buscarProdutoPorId(p.bling_id);
        const imagens = detalhe?.midia?.imagens?.internas || [];

        if (imagens.length > 0 && imagens[0].link) {
          const resultado = await baixarFotoBling(p.bling_id, imagens[0].link, uploadDir);
          await db.query(
            'UPDATE produtos SET foto_url = $1 WHERE bling_id = $2',
            [resultado.fotoUrl, p.bling_id]
          );
          if (resultado.baixada) baixadas++;
          else puladas++;
        } else {
          puladas++;
        }
      } catch (e) {
        console.warn(`[Sync Imagens] Erro em "${p.nome}":`, e.message);
        erros.push({ nome: p.nome, erro: e.message });
      }

      if (i < produtos.length - 1) {
        await new Promise(resolve => setTimeout(resolve, 1200));
      }
    }

    syncImagensStatus = {
      status: 'concluida',
      iniciada: syncImagensStatus.iniciada,
      concluida: new Date().toISOString(),
      baixadas,
      puladas,
      erros: erros.length > 0 ? erros : undefined
    };
    console.log(`[Sync Imagens] Concluída: ${baixadas} baixadas, ${puladas} puladas.`);
  } catch (erro) {
    console.error('[Sync Imagens] Erro:', erro.message);
    syncImagensStatus = { status: 'erro', erro: erro.message, concluida: new Date().toISOString() };
  } finally {
    syncImagensEmAndamento = false;
  }
}

async function sincronizarImagens(req, res) {
  if (syncImagensEmAndamento) {
    return res.json({ mensagem: 'Sincronização de imagens já em andamento. Aguarde.', status: 'em_andamento' });
  }
  _executarSyncImagens();
  res.json({ mensagem: 'Sincronização de imagens iniciada! Rodando em background.', status: 'iniciada' });
}

async function statusSyncImagens(req, res) {
  res.json(syncImagensStatus || { status: 'nunca_executada' });
}

// Upload de foto para um produto (máximo 3 fotos por produto)
async function uploadFoto(req, res) {
  const { id } = req.params;

  if (!req.file) {
    return res.status(400).json({ mensagem: 'Nenhuma foto enviada.' });
  }

  try {
    // Verifica limite de 3 fotos por produto
    const fotosExistentes = await produtoModel.listarFotos(id);
    if (fotosExistentes.length >= 3) {
      // Remove o arquivo temporário
      fs.unlinkSync(req.file.path);
      return res.status(400).json({ mensagem: 'Limite de 3 fotos por produto atingido. Remova uma antes de adicionar.' });
    }

    // Processa e redimensiona para 800x800px
    const uploadDir = path.join(process.env.UPLOAD_PATH || './uploads', 'produtos');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }

    const filename = `produto_${id}_${Date.now()}.jpg`;
    const destPath = path.join(uploadDir, filename);

    await sharp(req.file.path)
      .resize(800, 800, { fit: 'cover', position: 'center', withoutEnlargement: true })
      .jpeg({ quality: 85 })
      .toFile(destPath);

    // Remove arquivo temporário do multer
    fs.unlinkSync(req.file.path);

    const foto = await produtoModel.adicionarFoto(id, filename);

    res.status(201).json({
      mensagem: 'Foto adicionada com sucesso!',
      foto: { ...foto, url: `/uploads/produtos/${filename}` }
    });
  } catch (erro) {
    console.error('Erro ao fazer upload de foto:', erro);
    if (req.file && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
    res.status(500).json({ mensagem: 'Erro ao processar foto.' });
  }
}

// Remove foto de um produto
async function removerFoto(req, res) {
  const { id, fotoId } = req.params;

  try {
    const foto = await produtoModel.removerFoto(fotoId, id);
    if (!foto) return res.status(404).json({ mensagem: 'Foto não encontrada.' });

    // Remove o arquivo do disco
    const uploadDir = path.join(process.env.UPLOAD_PATH || './uploads', 'produtos');
    const filePath = path.join(uploadDir, foto.filename);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }

    res.json({ mensagem: 'Foto removida com sucesso!' });
  } catch (erro) {
    console.error('Erro ao remover foto:', erro);
    res.status(500).json({ mensagem: 'Erro ao remover foto.' });
  }
}

// Reordena fotos de um produto
async function reordenarFotos(req, res) {
  const { id } = req.params;
  const { ordem } = req.body; // array de IDs na nova sequência

  if (!Array.isArray(ordem)) {
    return res.status(400).json({ mensagem: 'Formato de ordem inválido.' });
  }

  try {
    await produtoModel.reordenarFotos(id, ordem);
    res.json({ mensagem: 'Fotos reordenadas com sucesso!' });
  } catch (erro) {
    res.status(500).json({ mensagem: 'Erro ao reordenar fotos.' });
  }
}

// Ativa ou desativa múltiplos produtos em massa
async function bulkAtualizarStatus(req, res) {
  const { ids, ativo } = req.body;

  if (!Array.isArray(ids) || ids.length === 0) {
    return res.status(400).json({ mensagem: 'Lista de IDs inválida.' });
  }
  if (typeof ativo !== 'boolean') {
    return res.status(400).json({ mensagem: 'Campo "ativo" deve ser boolean.' });
  }

  try {
    const atualizados = await produtoModel.bulkAtualizarAtivo(ids, ativo);
    const acao = ativo ? 'ativado' : 'desativado';
    res.json({
      mensagem: `${atualizados} produto${atualizados !== 1 ? 's' : ''} ${acao}${atualizados !== 1 ? 's' : ''} com sucesso!`,
      atualizados
    });
  } catch (erro) {
    console.error('Erro ao atualizar produtos em massa:', erro);
    res.status(500).json({ mensagem: 'Erro ao atualizar produtos.' });
  }
}

module.exports = {
  listar,
  buscarPorId,
  atualizar,
  bulkAtualizarStatus,
  sincronizarDoBling,
  statusSync,
  sincronizarImagens,
  statusSyncImagens,
  uploadFoto,
  removerFoto,
  reordenarFotos
};
