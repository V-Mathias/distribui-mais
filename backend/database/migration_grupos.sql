-- Migration: grupos de produtos
-- Execute: psql -U distribuidores_user -d distribuidores -f migration_grupos.sql

CREATE TABLE IF NOT EXISTS grupos_produtos (
  id          SERIAL PRIMARY KEY,
  nome        VARCHAR(255) NOT NULL,
  descricao   TEXT,
  categoria_id INTEGER REFERENCES categorias(id) ON DELETE SET NULL,
  ativo       BOOLEAN DEFAULT true,
  criado_em   TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS grupo_produto_itens (
  id         SERIAL PRIMARY KEY,
  grupo_id   INTEGER NOT NULL REFERENCES grupos_produtos(id) ON DELETE CASCADE,
  produto_id INTEGER NOT NULL REFERENCES produtos(id) ON DELETE CASCADE,
  ordem      INTEGER DEFAULT 0,
  UNIQUE (grupo_id, produto_id)
);

CREATE INDEX IF NOT EXISTS idx_gpi_grupo_id   ON grupo_produto_itens(grupo_id);
CREATE INDEX IF NOT EXISTS idx_gpi_produto_id ON grupo_produto_itens(produto_id);
