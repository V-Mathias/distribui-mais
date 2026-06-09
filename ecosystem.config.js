// Configuração do PM2 para manter o Distribui+ rodando continuamente
// Execute: pm2 start ecosystem.config.js
module.exports = {
  apps: [{
    name: 'distribui-mais',
    script: './server.js',
    cwd: '/var/www/distribui-mais/backend',
    instances: 1,
    autorestart: true,
    watch: false,
    max_memory_restart: '500M',
    env: {
      NODE_ENV: 'production'
    },
    error_file: '/var/log/distribui-mais/error.log',
    out_file: '/var/log/distribui-mais/out.log',
    log_date_format: 'YYYY-MM-DD HH:mm:ss Z'
  }]
};
