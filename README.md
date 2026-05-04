# Distribui+ — Sistema de Gestão de Pedidos
**Desenvolvido pela 290 Digital**

Sistema web para gestão de pedidos de distribuidoras, com integração à API V3 do Bling.

---

## Pré-requisitos (VPS Hostinger Linux)

- Ubuntu 20.04 ou superior
- Node.js 18+
- PostgreSQL 14+
- Nginx
- PM2

---

## 1. Instalação do Ambiente no VPS

### 1.1 Atualizar o sistema
```bash
sudo apt update && sudo apt upgrade -y
```

### 1.2 Instalar Node.js 18
```bash
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt install -y nodejs
node --version   # Deve mostrar v18.x.x
```

### 1.3 Instalar PostgreSQL
```bash
sudo apt install -y postgresql postgresql-contrib
sudo systemctl enable postgresql
sudo systemctl start postgresql
```

### 1.4 Instalar PM2 e Nginx
```bash
sudo npm install -g pm2
sudo apt install -y nginx
sudo systemctl enable nginx
```

---

## 2. Configuração do Banco de Dados

```bash
# Acessa o PostgreSQL como superusuário
sudo -u postgres psql

# Dentro do psql, execute:
CREATE USER distribui WITH PASSWORD 'sua_senha_segura';
CREATE DATABASE distribui_mais OWNER distribui;
GRANT ALL PRIVILEGES ON DATABASE distribui_mais TO distribui;
\q
```

### 2.1 Criar as tabelas
```bash
# Importa o schema (execute da raiz do projeto)
psql -U distribui -d distribui_mais -f backend/database/schema.sql
```

---

## 3. Configuração do Projeto

### 3.1 Upload do projeto para o VPS
```bash
# No seu computador local, compacte e envie
scp -r distribui-mais/ usuario@IP_DO_VPS:/var/www/

# Ou clone via git
git clone SEU_REPOSITORIO /var/www/distribui-mais
```

### 3.2 Instalar dependências do Node.js
```bash
cd /var/www/distribui-mais/backend
npm install --production
```

### 3.3 Criar o arquivo .env
```bash
cp /var/www/distribui-mais/backend/.env.example /var/www/distribui-mais/backend/.env
nano /var/www/distribui-mais/backend/.env
```

**Preencha todas as variáveis:**
```env
NODE_ENV=production
PORT=3000

DB_HOST=localhost
DB_PORT=5432
DB_NAME=distribui_mais
DB_USER=distribui
DB_PASSWORD=sua_senha_segura

JWT_SECRET=gere_um_secret_aleatorio_de_pelo_menos_32_chars

BLING_CLIENT_ID=seu_client_id
BLING_CLIENT_SECRET=seu_client_secret
BLING_ACCESS_TOKEN=seu_access_token
BLING_REFRESH_TOKEN=seu_refresh_token
BLING_BASE_URL=https://www.bling.com.br/Api/v3

UPLOAD_PATH=/var/www/distribui-mais/uploads
UPLOAD_MAX_SIZE_MB=5

APP_NOME=Distribui+
APP_EMPRESA=290 Digital
```

### 3.4 Criar pasta de uploads e logo
```bash
mkdir -p /var/www/distribui-mais/uploads/produtos
mkdir -p /var/www/distribui-mais/frontend/assets/logo

# Faça upload do logo
scp distribui-mais-logo.png usuario@IP_DO_VPS:/var/www/distribui-mais/frontend/assets/logo/
```

### 3.5 Criar o primeiro administrador
```bash
cd /var/www/distribui-mais/backend
node database/seed.js
# Siga as instruções no terminal
```

---

## 4. Configuração do PM2 (manter Node.js rodando)

### 4.1 Criar arquivo de configuração do PM2
```bash
cat > /var/www/distribui-mais/ecosystem.config.js << 'EOF'
module.exports = {
  apps: [{
    name: 'distribui-mais',
    script: './backend/server.js',
    cwd: '/var/www/distribui-mais',
    instances: 1,
    autorestart: true,
    watch: false,
    max_memory_restart: '500M',
    env: {
      NODE_ENV: 'production'
    }
  }]
};
EOF
```

### 4.2 Iniciar a aplicação
```bash
cd /var/www/distribui-mais
pm2 start ecosystem.config.js
pm2 save
pm2 startup   # Copie e execute o comando gerado para iniciar com o sistema
```

### 4.3 Verificar se está rodando
```bash
pm2 status
pm2 logs distribui-mais
```

---

## 5. Configuração do Nginx (proxy reverso)

### 5.1 Criar configuração do site
```bash
sudo nano /etc/nginx/sites-available/distribui-mais
```

**Conteúdo do arquivo (substitua SEU_DOMINIO):**
```nginx
server {
    listen 80;
    server_name SEU_DOMINIO.com.br www.SEU_DOMINIO.com.br;

    # Tamanho máximo de upload (para fotos de produtos)
    client_max_body_size 10M;

    # Proxy para o Node.js
    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }

    # Cache de assets estáticos
    location ~* \.(js|css|png|jpg|jpeg|gif|ico|svg|woff|woff2)$ {
        proxy_pass http://localhost:3000;
        proxy_cache_valid 200 1d;
        add_header Cache-Control "public, max-age=86400";
    }
}
```

### 5.2 Ativar o site e reiniciar Nginx
```bash
sudo ln -s /etc/nginx/sites-available/distribui-mais /etc/nginx/sites-enabled/
sudo nginx -t          # Verifica se a configuração está correta
sudo systemctl reload nginx
```

### 5.3 Configurar HTTPS com Let's Encrypt (recomendado)
```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d SEU_DOMINIO.com.br -d www.SEU_DOMINIO.com.br
```

---

## 6. Integração com a API V3 do Bling

### 6.1 Obter as credenciais OAuth 2.0

1. Acesse o painel do Bling → **API** → **Aplicativos**
2. Crie um novo aplicativo com as permissões:
   - `produtos.read`
   - `contatos.read`
   - `pedidos.write`
   - `tabelasDePreco.read`
3. Copie o **Client ID** e o **Client Secret**

### 6.2 Obter o Access Token inicial

```bash
# Gera a URL de autorização (substitua CLIENT_ID e REDIRECT_URI)
https://www.bling.com.br/Api/v3/oauth/authorize?response_type=code&client_id=CLIENT_ID&state=random123&redirect_uri=REDIRECT_URI

# Após autorizar, você receberá o code. Troque-o pelo token:
curl -X POST https://www.bling.com.br/Api/v3/oauth/token \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -H "Authorization: Basic BASE64(CLIENT_ID:CLIENT_SECRET)" \
  -d "grant_type=authorization_code&code=CODIGO_RECEBIDO&redirect_uri=REDIRECT_URI"
```

4. Copie o `access_token` e `refresh_token` para o `.env`

---

## 7. Comandos de Manutenção

### Reiniciar a aplicação
```bash
pm2 restart distribui-mais
```

### Ver logs em tempo real
```bash
pm2 logs distribui-mais --lines 100
```

### Atualizar após mudanças de código
```bash
cd /var/www/distribui-mais
# Upload dos novos arquivos...
pm2 restart distribui-mais
```

### Backup do banco de dados
```bash
pg_dump -U distribui distribui_mais > backup_$(date +%Y%m%d).sql
```

### Restaurar backup
```bash
psql -U distribui distribui_mais < backup_YYYYMMDD.sql
```

---

## 8. Estrutura de Pastas

```
distribui-mais/
├── frontend/                    # Interface web
│   ├── index.html               # Página de login
│   ├── catalogo.html            # Catálogo de produtos (cliente)
│   ├── pedido.html              # Revisão e confirmação de pedido
│   ├── historico.html           # Histórico de pedidos (cliente)
│   ├── admin/
│   │   ├── dashboard.html       # Painel administrativo
│   │   ├── pedidos.html         # Gestão de todos os pedidos
│   │   ├── clientes.html        # Gestão de clientes
│   │   └── produtos.html        # Gestão de produtos e fotos
│   ├── assets/
│   │   └── logo/
│   │       └── distribui-mais-logo.png   # ← coloque o logo aqui
│   ├── css/
│   │   └── style.css            # Design system completo
│   └── js/
│       ├── api.js               # Utilitário de requisições API
│       └── carrinho.js          # Gerenciamento do carrinho
│
├── backend/                     # Servidor Node.js
│   ├── server.js                # Ponto de entrada
│   ├── database.js              # Conexão PostgreSQL
│   ├── routes/                  # Definição de rotas
│   │   ├── auth.js
│   │   ├── clientes.js
│   │   ├── produtos.js
│   │   └── pedidos.js
│   ├── controllers/             # Lógica de negócio
│   │   ├── authController.js
│   │   ├── clientesController.js
│   │   ├── produtosController.js
│   │   └── pedidosController.js
│   ├── models/                  # Operações no banco de dados
│   │   ├── clienteModel.js
│   │   ├── produtoModel.js
│   │   └── pedidoModel.js
│   ├── services/
│   │   └── bling.js             # Integração API V3 Bling
│   ├── middleware/
│   │   └── auth.js              # Autenticação JWT
│   ├── database/
│   │   ├── schema.sql           # Estrutura do banco
│   │   └── seed.js              # Criação do primeiro admin
│   ├── .env                     # Variáveis de ambiente (NÃO commitar)
│   ├── .env.example             # Modelo das variáveis
│   └── package.json
│
├── uploads/                     # Fotos de produtos (gerada automaticamente)
│   └── produtos/
│
├── ecosystem.config.js          # Configuração do PM2
└── README.md
```

---

## 9. Formas de Pagamento Disponíveis

| Código | Descrição | Desconto |
|--------|-----------|----------|
| `a_vista` | À vista | 5% |
| `antecipado_7` | Antecipado 7 dias | 3% |
| `antecipado_14` | Antecipado 14 dias | 2% |
| `prazo_21` | Prazo 21 dias | 0% |
| `prazo_28` | Prazo 28 dias | 0% |
| `condicoes_especiais` | Condições especiais | 0% |

---

## 10. Primeiro Acesso de Cliente

1. Admin cadastra o cliente (manual ou importação do Bling)
2. Sistema gera uma **senha temporária** de 8 caracteres
3. Admin **copia a senha** exibida na tela e envia via WhatsApp
4. Cliente acessa o sistema com CPF/CNPJ + senha temporária
5. Sistema detecta primeiro acesso e solicita **criação de nova senha**
6. Após definir a senha, o cliente acessa normalmente

---

## 11. Personalização para Outros Clientes (Revenda do Sistema)

Para adaptar o sistema para outra distribuidora, altere apenas o arquivo `.env`:

```env
APP_NOME=NomeDaDistribuidora+
APP_EMPRESA=Nome da Empresa
BLING_CLIENT_ID=novo_client_id
BLING_ACCESS_TOKEN=novo_token
```

E substitua o arquivo `frontend/assets/logo/distribui-mais-logo.png` pelo logo do novo cliente.

---

## Suporte e Contato

**290 Digital** — Desenvolvimento de sistemas para distribuidoras  
Sistema desenvolvido com Node.js + PostgreSQL + Bling API V3
