-- ============================================
-- Schema do Banco de Dados - Distribui+
-- Desenvolvido pela 290 Digital
-- ============================================

-- Tabela de administradores do sistema
CREATE TABLE IF NOT EXISTS admins (
  id SERIAL PRIMARY KEY,
  nome VARCHAR(255) NOT NULL,
  usuario VARCHAR(100) UNIQUE NOT NULL,
  senha_hash VARCHAR(255) NOT NULL,
  ativo BOOLEAN DEFAULT true,
  criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  atualizado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Tabela de clientes (sincronizados do Bling ou cadastrados manualmente)
CREATE TABLE IF NOT EXISTS clientes (
  id SERIAL PRIMARY KEY,
  bling_id BIGINT UNIQUE,
  nome VARCHAR(255) NOT NULL,
  cpf_cnpj VARCHAR(20) UNIQUE NOT NULL,
  email VARCHAR(255),
  telefone VARCHAR(30),
  tipo_cliente VARCHAR(100),
  tabela_preco_bling_id BIGINT,
  tabela_preco_nome VARCHAR(255),
  forma_pagamento VARCHAR(100),
  senha_hash VARCHAR(255),
  senha_temporaria VARCHAR(20),
  primeiro_acesso BOOLEAN DEFAULT true,
  ativo BOOLEAN DEFAULT true,
  criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  atualizado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Tabela de categorias de produtos (sincronizadas do Bling)
CREATE TABLE IF NOT EXISTS categorias (
  id SERIAL PRIMARY KEY,
  bling_id BIGINT UNIQUE NOT NULL,
  nome VARCHAR(255) NOT NULL,
  categoria_pai BIGINT,
  criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Tabela de produtos (sincronizados do Bling)
CREATE TABLE IF NOT EXISTS produtos (
  id SERIAL PRIMARY KEY,
  bling_id BIGINT UNIQUE,
  nome VARCHAR(255) NOT NULL,
  descricao TEXT,
  codigo VARCHAR(100),
  preco_base DECIMAL(10,2) DEFAULT 0.00,
  foto_url TEXT,
  categoria_id INTEGER REFERENCES categorias(id),
  ativo BOOLEAN DEFAULT true,
  sincronizado_em TIMESTAMP,
  criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  atualizado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Adiciona colunas em bancos já existentes (idempotente)
ALTER TABLE produtos ADD COLUMN IF NOT EXISTS foto_url TEXT;
ALTER TABLE produtos ADD COLUMN IF NOT EXISTS categoria_id INTEGER;

-- Tabela de fotos dos produtos (gerenciadas pelo admin)
CREATE TABLE IF NOT EXISTS produto_fotos (
  id SERIAL PRIMARY KEY,
  produto_id INTEGER NOT NULL REFERENCES produtos(id) ON DELETE CASCADE,
  filename VARCHAR(255) NOT NULL,
  ordem INTEGER DEFAULT 0,
  criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Tabela de pedidos
CREATE TABLE IF NOT EXISTS pedidos (
  id SERIAL PRIMARY KEY,
  cliente_id INTEGER NOT NULL REFERENCES clientes(id),
  bling_pedido_id BIGINT UNIQUE,
  numero_pedido VARCHAR(50),
  forma_pagamento VARCHAR(100),
  desconto_percentual DECIMAL(5,2) DEFAULT 0.00,
  subtotal DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  total DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  observacoes TEXT,
  status VARCHAR(50) DEFAULT 'enviado',
  criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  atualizado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Tabela de itens dos pedidos
CREATE TABLE IF NOT EXISTS pedido_itens (
  id SERIAL PRIMARY KEY,
  pedido_id INTEGER NOT NULL REFERENCES pedidos(id) ON DELETE CASCADE,
  produto_id INTEGER REFERENCES produtos(id),
  bling_produto_id BIGINT,
  nome_produto VARCHAR(255) NOT NULL,
  codigo_produto VARCHAR(100),
  quantidade INTEGER NOT NULL CHECK (quantidade > 0),
  preco_unitario DECIMAL(10,2) NOT NULL,
  subtotal DECIMAL(10,2) NOT NULL
);

-- Tabela de configurações gerais do sistema
CREATE TABLE IF NOT EXISTS configuracoes (
  id SERIAL PRIMARY KEY,
  chave VARCHAR(100) UNIQUE NOT NULL,
  valor TEXT,
  descricao VARCHAR(255),
  atualizado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ============================================
-- Índices para melhor performance
-- ============================================
CREATE INDEX IF NOT EXISTS idx_clientes_cpf_cnpj ON clientes(cpf_cnpj);
CREATE INDEX IF NOT EXISTS idx_clientes_bling_id ON clientes(bling_id);
CREATE INDEX IF NOT EXISTS idx_clientes_ativo ON clientes(ativo);
CREATE INDEX IF NOT EXISTS idx_produtos_bling_id ON produtos(bling_id);
CREATE INDEX IF NOT EXISTS idx_produtos_ativo ON produtos(ativo);
CREATE INDEX IF NOT EXISTS idx_produtos_categoria ON produtos(categoria_id);
CREATE INDEX IF NOT EXISTS idx_categorias_bling_id ON categorias(bling_id);
CREATE INDEX IF NOT EXISTS idx_pedidos_cliente_id ON pedidos(cliente_id);
CREATE INDEX IF NOT EXISTS idx_pedidos_criado_em ON pedidos(criado_em);
CREATE INDEX IF NOT EXISTS idx_produto_fotos_produto ON produto_fotos(produto_id);
CREATE INDEX IF NOT EXISTS idx_produto_fotos_ordem ON produto_fotos(produto_id, ordem);

-- ============================================
-- Dados iniciais do sistema
-- ============================================
INSERT INTO configuracoes (chave, valor, descricao) VALUES
  ('app_nome', 'Distribui+', 'Nome do sistema'),
  ('app_empresa', '290 Digital', 'Empresa desenvolvedora'),
  ('bling_ultima_sync_produtos', NULL, 'Data da última sincronização de produtos'),
  ('bling_ultima_sync_clientes', NULL, 'Data da última sincronização de clientes')
ON CONFLICT (chave) DO NOTHING;

-- ============================================
-- IMPORTANTE: Crie o admin com o script seed.js
-- Execute: node database/seed.js
-- ============================================
