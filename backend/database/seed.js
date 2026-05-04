// Script para criar o primeiro administrador do sistema
// Executar: node database/seed.js
require('dotenv').config({ path: '../.env' });
const bcrypt = require('bcryptjs');
const { Pool } = require('pg');
const readline = require('readline');

const pool = new Pool({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD
});

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

const pergunta = (texto) => new Promise((resolve) => rl.question(texto, resolve));

async function criarAdmin() {
  console.log('\n=== Configuração do Administrador - Distribui+ ===\n');

  try {
    const nome = await pergunta('Nome do administrador: ');
    const usuario = await pergunta('Usuário (login): ');
    const senha = await pergunta('Senha: ');

    if (!nome || !usuario || !senha) {
      console.error('Todos os campos são obrigatórios.');
      process.exit(1);
    }

    const senhaHash = await bcrypt.hash(senha, 10);

    const resultado = await pool.query(
      `INSERT INTO admins (nome, usuario, senha_hash)
       VALUES ($1, $2, $3)
       ON CONFLICT (usuario) DO UPDATE SET senha_hash = $3, nome = $1
       RETURNING id, nome, usuario`,
      [nome, usuario, senhaHash]
    );

    console.log('\nAdministrador criado com sucesso!');
    console.log(`ID: ${resultado.rows[0].id}`);
    console.log(`Nome: ${resultado.rows[0].nome}`);
    console.log(`Usuário: ${resultado.rows[0].usuario}`);
    console.log('\nVocê já pode fazer login no sistema.\n');

  } catch (erro) {
    console.error('Erro ao criar administrador:', erro.message);
  } finally {
    rl.close();
    await pool.end();
  }
}

criarAdmin();
