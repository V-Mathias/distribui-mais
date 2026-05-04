const http = require('http');
const https = require('https');
const fs = require('fs');
const url = require('url');
const crypto = require('crypto');

const CLIENT_ID = '03c9c209cd849d9a80d578d3f9246e404e3dbce7';
const CLIENT_SECRET = '2737eeccbd60094424b3cddfc9ea01e39da71e7f86889d4f1e5124307ad4';
const REDIRECT_URI = 'http://localhost:3001/callback';
const ENV_PATH = __dirname + '/.env';

const STATE = crypto.randomBytes(16).toString('hex');

const AUTH_URL =
  'https://www.bling.com.br/Api/v3/oauth/authorize' +
  '?response_type=code' +
  '&client_id=' + CLIENT_ID +
  '&redirect_uri=' + encodeURIComponent(REDIRECT_URI) +
  '&state=' + STATE;

function trocaCodigoPorTokens(code) {
  return new Promise((resolve, reject) => {
    const credentials = Buffer.from(CLIENT_ID + ':' + CLIENT_SECRET).toString('base64');
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: REDIRECT_URI,
    }).toString();

    const options = {
      hostname: 'www.bling.com.br',
      path: '/Api/v3/oauth/token',
      method: 'POST',
      headers: {
        'Authorization': 'Basic ' + credentials,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(body),
      },
    };

    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          if (json.access_token) {
            resolve(json);
          } else {
            reject(new Error('Resposta inesperada do Bling:\n' + data));
          }
        } catch {
          reject(new Error('Falha ao parsear resposta:\n' + data));
        }
      });
    });

    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

function salvaTokensNoEnv(accessToken, refreshToken) {
  let conteudo = fs.readFileSync(ENV_PATH, 'utf8');

  conteudo = conteudo.replace(
    /^BLING_ACCESS_TOKEN=.*/m,
    'BLING_ACCESS_TOKEN=' + accessToken
  );
  conteudo = conteudo.replace(
    /^BLING_REFRESH_TOKEN=.*/m,
    'BLING_REFRESH_TOKEN=' + refreshToken
  );

  fs.writeFileSync(ENV_PATH, conteudo, 'utf8');
}

const server = http.createServer(async (req, res) => {
  const parsed = url.parse(req.url, true);

  if (parsed.pathname !== '/callback') {
    res.writeHead(404);
    res.end('Not found');
    return;
  }

  const code = parsed.query.code;
  if (!code) {
    res.writeHead(400);
    res.end('Código de autorização ausente na URL.');
    return;
  }

  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(`
    <html><body style="font-family:sans-serif;padding:2rem">
      <h2>✅ Código recebido!</h2>
      <p>Trocando pelo Access Token… verifique o terminal.</p>
    </body></html>
  `);

  console.log('\n🔄 Código recebido. Trocando por tokens...\n');

  try {
    const tokens = await trocaCodigoPorTokens(code);

    console.log('✅ Tokens obtidos com sucesso!\n');
    console.log('ACCESS_TOKEN :', tokens.access_token);
    console.log('REFRESH_TOKEN:', tokens.refresh_token);
    console.log('Expira em    :', tokens.expires_in, 'segundos\n');

    salvaTokensNoEnv(tokens.access_token, tokens.refresh_token);

    console.log('💾 Tokens salvos em .env (BLING_ACCESS_TOKEN / BLING_REFRESH_TOKEN)');
    console.log('\n🎉 Autorização concluída. Encerrando servidor...\n');
  } catch (err) {
    console.error('❌ Erro ao obter tokens:', err.message);
  } finally {
    server.close();
  }
});

server.listen(3001, () => {
  console.log('');
  console.log('='.repeat(60));
  console.log('  Gerador de Token Bling — OAuth 2.0');
  console.log('='.repeat(60));
  console.log('\n1. Abra o link abaixo no navegador para autorizar o app:');
  console.log('\n   ' + AUTH_URL + '\n');
  console.log('2. Após autorizar, o token será capturado automaticamente.');
  console.log('3. O servidor encerrará sozinho ao concluir.\n');
  console.log('='.repeat(60));
  console.log('');
});
