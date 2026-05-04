// Conexão com o banco de dados PostgreSQL
const { Pool } = require('pg');

// Pool de conexões configurado via variáveis de ambiente
const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT) || 5432,
  database: process.env.DB_NAME || 'distribui_mais',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD,
  max: 20,                // máximo de conexões simultâneas
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000
});

// Verificar conexão ao iniciar
pool.connect((err, client, done) => {
  if (err) {
    console.error('Erro ao conectar ao PostgreSQL:', err.message);
  } else {
    console.log('PostgreSQL conectado com sucesso.');
    done();
  }
});

module.exports = pool;
