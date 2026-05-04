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

  try {
    const resultado = await produtoModel.listar({
      pagina: parseInt(pagina),
      limite: parseInt(limite),
      busca,
      ativo: ativo === 'false' ? false : true,
      categoriaId: categoriaId || null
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
// Retorna { fotoUrl, baixada } — se o arquivo já existir, pula o download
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

  await sharp(Buffer.from(resposta.data))
    .resize(800, 800, { fit: 'cover', position: 'center' })
    .jpeg({ quality: 85 })
    .toFile(destPath);

  return { fotoUrl: `/uploads/produtos/${filename}`, baixada: true };
}

// Sincroniza produtos do Bling para o banco local
// Busca detalhes individuais para obter midia.imagens.internas, processa em lotes de 3
async function sincronizarDoBling(req, res) {
  try {
    const produtos = await blingService.buscarTodosProdutos();

    if (!produtos || produtos.length === 0) {
      return res.json({ mensagem: 'Nenhum produto encontrado no Bling.', sincronizados: 0 });
    }

    const categorias = await categoriaModel.listar();

    const uploadDir = path.join(process.env.UPLOAD_PATH || './uploads', 'produtos');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }

    let sincronizados = 0;
    let fotosDownload = 0;
    const erros = [];

    // Lotes de 2 para não sobrecarregar a API do Bling
    for (let i = 0; i < produtos.length; i += 2) {
      const lote = produtos.slice(i, i + 2);

      await Promise.all(lote.map(async (p) => {
        try {
          const categoriaId = inferirCategoria(p.nome, categorias);
          let fotoUrl = null;

          try {
            const detalhe = await blingService.buscarProdutoPorId(p.id);
            const imagens = detalhe?.midia?.imagens?.internas || [];

            if (imagens.length > 0 && imagens[0].link) {
              const resultado = await baixarFotoBling(p.id, imagens[0].link, uploadDir);
              fotoUrl = resultado.fotoUrl;
              if (resultado.baixada) fotosDownload++;
            }
          } catch (erroFoto) {
            console.warn(`[Sync] Foto não baixada para "${p.nome}":`, erroFoto.message);
          }

          await produtoModel.upsert({
            blingId: p.id,
            nome: p.nome,
            descricao: p.descricaoComplementar || p.descricao || '',
            codigo: p.codigo,
            precoBase: parseFloat(p.preco) || 0,
            fotoUrl,
            categoriaId
          });
          sincronizados++;
        } catch (e) {
          erros.push({ nome: p.nome, erro: e.message });
        }
      }));

      // Aguarda 1000ms entre lotes para respeitar o rate limit do Bling
      await new Promise(resolve => setTimeout(resolve, 1000));
    }

    await require('../database').query(
      `UPDATE configuracoes SET valor = $1 WHERE chave = 'bling_ultima_sync_produtos'`,
      [new Date().toISOString()]
    );

    res.json({
      mensagem: `Sincronização concluída! ${sincronizados} produtos processados, ${fotosDownload} fotos baixadas.`,
      sincronizados,
      fotosDownload,
      erros: erros.length > 0 ? erros : undefined
    });
  } catch (erro) {
    console.error('Erro ao sincronizar produtos:', erro);
    res.status(500).json({ mensagem: `Erro ao sincronizar: ${erro.message}` });
  }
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
      .resize(800, 800, { fit: 'cover', position: 'center' })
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

module.exports = {
  listar,
  buscarPorId,
  atualizar,
  sincronizarDoBling,
  uploadFoto,
  removerFoto,
  reordenarFotos
};
