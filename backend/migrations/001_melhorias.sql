-- Migração 001: Formas de pagamento por cliente, entrega/retirada, status pipeline, funcionário
-- Execute no PostgreSQL: psql -d distribui_mais -f migrations/001_melhorias.sql

-- 1. Adiciona formas_pagamento_liberadas e endereco em clientes
ALTER TABLE clientes ADD COLUMN IF NOT EXISTS formas_pagamento_liberadas JSONB DEFAULT '[]';
ALTER TABLE clientes ADD COLUMN IF NOT EXISTS endereco TEXT;

-- 2. Adiciona tipo em admins para suporte a funcionário
ALTER TABLE admins ADD COLUMN IF NOT EXISTS tipo VARCHAR(20) DEFAULT 'admin';

-- 3. Garante que a coluna status existe em pedidos com default correto
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'pedidos' AND column_name = 'status'
  ) THEN
    ALTER TABLE pedidos ADD COLUMN status VARCHAR(50) DEFAULT 'aguardando_aprovacao';
  ELSE
    ALTER TABLE pedidos ALTER COLUMN status SET DEFAULT 'aguardando_aprovacao';
  END IF;
END $$;

-- Atualiza registros existentes sem status
UPDATE pedidos SET status = 'aguardando_aprovacao' WHERE status IS NULL OR status = '';

-- 4. Adiciona campos de entrega/retirada em pedidos
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS tipo_entrega VARCHAR(20);
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS endereco_entrega TEXT;
