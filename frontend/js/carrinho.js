// Gerenciamento do carrinho de compras (armazenado no localStorage)
// Utilizado nas páginas catalogo.html e pedido.html

const CHAVE_CARRINHO = 'distribui_carrinho';

// Retorna os itens do carrinho
function getCarrinho() {
  try {
    return JSON.parse(localStorage.getItem(CHAVE_CARRINHO) || '[]');
  } catch {
    return [];
  }
}

// Salva o carrinho no localStorage
function salvarCarrinho(itens) {
  localStorage.setItem(CHAVE_CARRINHO, JSON.stringify(itens));
  atualizarBadgeCarrinho();
}

// Adiciona produto ao carrinho ou incrementa quantidade
function adicionarAoCarrinho(produto, quantidade = 1) {
  const itens = getCarrinho();
  const idx = itens.findIndex(i => i.produtoId === produto.id);

  if (idx >= 0) {
    itens[idx].quantidade += quantidade;
    if (!itens[idx].foto) {
      itens[idx].foto = produto.fotos && produto.fotos[0]
        ? `/uploads/produtos/${produto.fotos[0].filename}`
        : (produto.foto_url || null);
    }
  } else {
    itens.push({
      produtoId: produto.id,
      blingProdutoId: produto.bling_id,
      nome: produto.nome,
      codigo: produto.codigo,
      precoUnitario: parseFloat(produto.preco_base),
      quantidade,
      foto: produto.fotos && produto.fotos[0] ? `/uploads/produtos/${produto.fotos[0].filename}` : (produto.foto_url || null)
    });
  }

  salvarCarrinho(itens);
  return itens;
}

// Remove item do carrinho pelo ID do produto
function removerDoCarrinho(produtoId) {
  const itens = getCarrinho().filter(i => i.produtoId !== produtoId);
  salvarCarrinho(itens);
  return itens;
}

// Atualiza quantidade de um item no carrinho
function atualizarQuantidade(produtoId, novaQtd) {
  const itens = getCarrinho();
  const idx = itens.findIndex(i => i.produtoId === produtoId);

  if (idx >= 0) {
    if (novaQtd <= 0) {
      itens.splice(idx, 1);
    } else {
      itens[idx].quantidade = novaQtd;
    }
  }

  salvarCarrinho(itens);
  return itens;
}

// Limpa o carrinho
function limparCarrinho() {
  salvarCarrinho([]);
}

// Calcula totais do carrinho
function calcularTotais(itens, descontoPercentual = 0) {
  const subtotal = itens.reduce((acc, item) => acc + (item.precoUnitario * item.quantidade), 0);
  const valorDesconto = subtotal * descontoPercentual / 100;
  const total = subtotal - valorDesconto;

  return {
    subtotal: parseFloat(subtotal.toFixed(2)),
    valorDesconto: parseFloat(valorDesconto.toFixed(2)),
    total: parseFloat(total.toFixed(2)),
    totalItens: itens.reduce((acc, i) => acc + i.quantidade, 0)
  };
}

// Atualiza o badge do botão flutuante do carrinho
function atualizarBadgeCarrinho() {
  const itens = getCarrinho();
  const total = itens.reduce((acc, i) => acc + i.quantidade, 0);

  ['carrinho-badge', 'carrinho-badge-nav'].forEach(id => {
    const badge = document.getElementById(id);
    if (!badge) return;
    badge.textContent = total;
    badge.style.display = total > 0 ? 'flex' : 'none';
  });
}

// Renderiza o painel lateral do carrinho
function renderizarCarrinho() {
  const lista = document.getElementById('carrinho-itens');
  if (!lista) return;

  const itens = getCarrinho();
  const usuario = getUsuario();
  const desconto = usuario?.descontoPercentual || 0;
  const totais = calcularTotais(itens, desconto);

  if (itens.length === 0) {
    lista.innerHTML = `
      <div class="carrinho-vazio">
        <div class="icon">🛒</div>
        <p>Seu carrinho está vazio.<br>Adicione produtos do catálogo.</p>
      </div>`;
  } else {
    lista.innerHTML = itens.map(item => {
      const imgSrc = item.foto || (item.blingProdutoId ? `/uploads/produtos/${item.blingProdutoId}.jpg` : null);
      return `
      <div class="carrinho-item">
        ${imgSrc
          ? `<img src="${imgSrc}" alt="${item.nome}" class="carrinho-item-foto" onerror="this.outerHTML='<div class=carrinho-item-foto style=background:var(--bg-input);display:flex;align-items:center;justify-content:center;color:var(--cinza-escuro)>📦</div>'">`
          : `<div class="carrinho-item-foto" style="background:var(--bg-input);display:flex;align-items:center;justify-content:center;color:var(--cinza-escuro)">📦</div>`
        }
        <div class="carrinho-item-info">
          <div class="carrinho-item-nome">${item.nome}</div>
          <div class="carrinho-item-preco">${formatarDinheiro(item.precoUnitario)} / un.</div>
          <div class="carrinho-item-controles">
            <button class="qty-btn" onclick="alterarQtd(${item.produtoId}, -1)">−</button>
            <span class="qty-valor">${item.quantidade}</span>
            <button class="qty-btn" onclick="alterarQtd(${item.produtoId}, 1)">+</button>
            <span style="margin-left:0.25rem;font-size:0.82rem;color:var(--verde);font-weight:600">
              = ${formatarDinheiro(item.precoUnitario * item.quantidade)}
            </span>
          </div>
        </div>
        <button class="btn-remover-item" onclick="removerItem(${item.produtoId})" title="Remover">✕</button>
      </div>`;
    }).join('');
  }

  // Totais
  const totaisEl = document.getElementById('carrinho-totais');
  if (totaisEl) {
    if (desconto > 0) {
      totaisEl.innerHTML = `
        <div class="carrinho-desconto">
          🏷️ Desconto de ${desconto}% (${getFormaPagamento(usuario?.formaPagamento)?.label || ''})
        </div>
        <div class="carrinho-totais">
          <div class="carrinho-linha"><span>Subtotal</span><span>${formatarDinheiro(totais.subtotal)}</span></div>
          <div class="carrinho-linha"><span>Desconto (${desconto}%)</span><span>− ${formatarDinheiro(totais.valorDesconto)}</span></div>
          <div class="carrinho-total-final"><span>Total</span><span>${formatarDinheiro(totais.total)}</span></div>
        </div>`;
    } else {
      totaisEl.innerHTML = `
        <div class="carrinho-totais">
          <div class="carrinho-linha"><span>Total de itens</span><span>${totais.totalItens}</span></div>
          <div class="carrinho-total-final"><span>Total</span><span>${formatarDinheiro(totais.total)}</span></div>
        </div>`;
    }
  }

  const btnFinalizar = document.getElementById('btn-finalizar-pedido');
  if (btnFinalizar) {
    btnFinalizar.disabled = itens.length === 0;
  }
}

// Ações dos botões do carrinho
function alterarQtd(produtoId, delta) {
  const itens = getCarrinho();
  const item = itens.find(i => i.produtoId === produtoId);
  if (item) {
    atualizarQuantidade(produtoId, item.quantidade + delta);
    renderizarCarrinho();
  }
}

function removerItem(produtoId) {
  removerDoCarrinho(produtoId);
  renderizarCarrinho();
}

// Busca fotos da API para itens do carrinho que não têm foto salva
async function enriquecerFotosCarrinho() {
  const itens = getCarrinho();
  const semFoto = itens.filter(i => !i.foto);
  if (!semFoto.length) return false;

  let atualizou = false;
  await Promise.all(semFoto.map(async item => {
    try {
      const produto = await apiGet(`/produtos/${item.produtoId}`);
      const foto = produto.fotos && produto.fotos[0]
        ? `/uploads/produtos/${produto.fotos[0].filename}`
        : (produto.foto_url || null);
      if (foto) {
        item.foto = foto;
        atualizou = true;
      }
    } catch {}
  }));

  if (atualizou) salvarCarrinho(itens);
  return atualizou;
}

// Abre e fecha o painel do carrinho
async function abrirCarrinho() {
  document.getElementById('carrinho-painel')?.classList.add('aberto');
  document.getElementById('carrinho-overlay')?.classList.add('visivel');
  renderizarCarrinho();
  const atualizou = await enriquecerFotosCarrinho();
  if (atualizou) renderizarCarrinho();
}

function fecharCarrinho() {
  document.getElementById('carrinho-painel')?.classList.remove('aberto');
  document.getElementById('carrinho-overlay')?.classList.remove('visivel');
}
