-- Adiciona colunas de endereço estruturado na tabela clientes
-- Seguro para rodar em banco já existente (IF NOT EXISTS)
ALTER TABLE clientes ADD COLUMN IF NOT EXISTS endereco_logradouro VARCHAR(255);
ALTER TABLE clientes ADD COLUMN IF NOT EXISTS endereco_numero     VARCHAR(30);
ALTER TABLE clientes ADD COLUMN IF NOT EXISTS endereco_complemento VARCHAR(100);
ALTER TABLE clientes ADD COLUMN IF NOT EXISTS endereco_bairro     VARCHAR(100);
ALTER TABLE clientes ADD COLUMN IF NOT EXISTS endereco_cidade     VARCHAR(100);
ALTER TABLE clientes ADD COLUMN IF NOT EXISTS endereco_estado     CHAR(2);
ALTER TABLE clientes ADD COLUMN IF NOT EXISTS endereco_cep        VARCHAR(10);
