// Utilitário de API — wrapper do fetch com autenticação automática
// Usado por todas as páginas do Distribui+

const API_BASE = '/api';

function getToken() {
  return localStorage.getItem('distribui_token');
}

function setToken(token) {
  localStorage.setItem('distribui_token', token);
}

function removeToken() {
  localStorage.removeItem('distribui_token');
  localStorage.removeItem('distribui_usuario');
}

function getUsuario() {
  try {
    return JSON.parse(localStorage.getItem('distribui_usuario') || 'null');
  } catch {
    return null;
  }
}

function setUsuario(usuario) {
  localStorage.setItem('distribui_usuario', JSON.stringify(usuario));
}

function isLogado() {
  return !!getToken();
}

function isAdmin() {
  const u = getUsuario();
  return u?.tipo === 'admin';
}

function isFuncionario() {
  const u = getUsuario();
  return u?.tipo === 'funcionario';
}

function isAdminOrFuncionario() {
  const u = getUsuario();
  return u?.tipo === 'admin' || u?.tipo === 'funcionario';
}

// Wrapper principal para requisições autenticadas
async function api(endpoint, opcoes = {}) {
  const token = getToken();

  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
    ...(opcoes.headers || {})
  };

  if (opcoes.body instanceof FormData) {
    delete headers['Content-Type'];
  }

  try {
    const resposta = await fetch(`${API_BASE}${endpoint}`, {
      ...opcoes,
      headers
    });

    if (resposta.status === 401) {
      removeToken();
      window.location.href = '/index.html';
      return;
    }

    const contentType = resposta.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      throw new Error(`Servidor retornou resposta inesperada (${resposta.status}). Tente novamente.`);
    }

    const dados = await resposta.json();

    if (!resposta.ok) {
      throw new Error(dados.mensagem || `Erro ${resposta.status}`);
    }

    return dados;
  } catch (erro) {
    if (erro.name === 'TypeError' && erro.message.includes('fetch')) {
      throw new Error('Não foi possível conectar ao servidor. Verifique sua conexão.');
    }
    throw erro;
  }
}

const apiGet    = (url)          => api(url, { method: 'GET' });
const apiPost   = (url, corpo)   => api(url, { method: 'POST',  body: JSON.stringify(corpo) });
const apiPut    = (url, corpo)   => api(url, { method: 'PUT',   body: JSON.stringify(corpo) });
const apiPatch  = (url, corpo)   => api(url, { method: 'PATCH', body: JSON.stringify(corpo) });
const apiDelete = (url)          => api(url, { method: 'DELETE' });

async function apiUpload(url, formData) {
  return api(url, { method: 'POST', body: formData, headers: {} });
}

function exigirLogin() {
  if (!isLogado()) {
    window.location.href = '/index.html';
    return false;
  }
  return true;
}

function exigirAdmin() {
  if (!isLogado()) {
    window.location.href = '/index.html';
    return false;
  }
  if (!isAdmin()) {
    window.location.href = '/catalogo.html';
    return false;
  }
  return true;
}

function exigirFuncionarioOuAdmin() {
  if (!isLogado()) {
    window.location.href = '/index.html';
    return false;
  }
  if (!isAdminOrFuncionario()) {
    window.location.href = '/index.html';
    return false;
  }
  return true;
}

// Exibe notificação toast na tela
function toast(mensagem, tipo = 'sucesso', duracao = 4000) {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.className = 'toast-container';
    document.body.appendChild(container);
  }

  const el = document.createElement('div');
  el.className = `toast ${tipo === 'erro' ? 'erro' : tipo === 'aviso' ? 'aviso' : tipo === 'info' ? 'info' : ''}`;
  el.textContent = mensagem;
  container.appendChild(el);

  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateX(100%)';
    el.style.transition = 'all 0.3s ease';
    setTimeout(() => el.remove(), 300);
  }, duracao);
}

function formatarDinheiro(valor) {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  }).format(valor || 0);
}

function formatarData(dataStr) {
  if (!dataStr) return '—';
  return new Date(dataStr).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function formatarCpfCnpj(valor) {
  const v = (valor || '').replace(/\D/g, '');
  if (v.length === 11) {
    return v.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
  }
  if (v.length === 14) {
    return v.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
  }
  return valor;
}

// Formas de pagamento e seus descontos
const FORMAS_PAGAMENTO = [
  { valor: 'a_vista',            label: 'PIX',                desconto: 5  },
  { valor: 'antecipado_7',       label: 'Boleto 7 dias',      desconto: 3  },
  { valor: 'antecipado_14',      label: 'Boleto 14 dias',     desconto: 2  },
  { valor: 'prazo_21',           label: 'Boleto 21 dias',     desconto: 0  },
  { valor: 'prazo_28',           label: 'Boleto 28 dias',     desconto: 0  },
  { valor: 'fechamento_30',      label: 'Boleto Fechamento',  desconto: 0  },
  { valor: 'condicoes_especiais',label: 'Cartão de crédito',  desconto: 0  }
];

function getFormaPagamento(valor) {
  return FORMAS_PAGAMENTO.find(f => f.valor === valor) || { label: valor, desconto: 0 };
}

// Status dos pedidos
const STATUS_PEDIDO = {
  aguardando_aprovacao: { label: 'Aguardando aprovação', step: 0, cor: 'laranja' },
  pagamento_confirmado: { label: 'Pagamento confirmado',  step: 1, cor: 'azul'   },
  aprovado:             { label: 'Aprovado',              step: 2, cor: 'verde'  },
  em_preparacao:        { label: 'Em preparação',         step: 3, cor: 'laranja'},
  pronto_entrega:       { label: 'Pronto p/ entrega',     step: 4, cor: 'verde'  },
  pronto_retirada:      { label: 'Pronto p/ retirada',    step: 4, cor: 'verde'  }
};

function getStatusPedido(status) {
  return STATUS_PEDIDO[status] || { label: status || 'Pendente', step: 0, cor: 'cinza' };
}

// Barra visual de progresso de status
function renderizarStatusBar(status, tipoEntrega) {
  const etapas = ['Recebido', 'Pgto. conf.', 'Aprovado', 'Em preparo', tipoEntrega === 'retirada' ? 'P/ retirada' : 'P/ entrega'];
  const info = getStatusPedido(status);
  const step = info.step;

  const cor = step >= 4 ? 'var(--verde)' : step >= 2 ? '#3b82f6' : 'var(--laranja)';

  return `<div style="margin-top:0.5rem">
    <div style="display:flex;align-items:flex-end;gap:2px;margin-bottom:0.3rem">
      ${etapas.map((s, i) => `
        <div style="flex:1;text-align:center">
          <div style="height:4px;background:${i <= step ? cor : 'rgba(255,255,255,0.1)'};border-radius:2px;margin-bottom:0.2rem"></div>
          <div style="font-size:0.62rem;color:${i <= step ? 'var(--cinza-claro)' : 'var(--cinza-escuro)'};line-height:1.2">${s}</div>
        </div>`).join('')}
    </div>
    <div style="font-size:0.72rem;color:${cor};font-weight:600">${info.label}</div>
  </div>`;
}

// Preenche o cabeçalho da página com logo e info do usuário
function inicializarHeader() {
  const usuario = getUsuario();
  if (!usuario) return;

  const nomeEl = document.getElementById('header-usuario-nome');
  if (nomeEl) nomeEl.textContent = usuario.nome;

  const btnSair = document.getElementById('btn-sair');
  if (btnSair) {
    btnSair.addEventListener('click', () => {
      removeToken();
      window.location.href = '/index.html';
    });
  }
}
