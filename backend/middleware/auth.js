// Middlewares de autenticação e autorização JWT
const jwt = require('jsonwebtoken');

// Verifica se o token JWT é válido
function verificarToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ mensagem: 'Acesso negado. Token não fornecido.' });
  }

  try {
    const dados = jwt.verify(token, process.env.JWT_SECRET);
    req.usuario = dados;
    next();
  } catch (erro) {
    return res.status(401).json({ mensagem: 'Token inválido ou expirado. Faça login novamente.' });
  }
}

// Verifica se o usuário autenticado é administrador
function isAdmin(req, res, next) {
  verificarToken(req, res, () => {
    if (req.usuario.tipo !== 'admin') {
      return res.status(403).json({ mensagem: 'Acesso restrito a administradores.' });
    }
    next();
  });
}

// Verifica se o usuário é funcionário
function isFuncionario(req, res, next) {
  verificarToken(req, res, () => {
    if (req.usuario.tipo !== 'funcionario') {
      return res.status(403).json({ mensagem: 'Acesso restrito a funcionários.' });
    }
    next();
  });
}

// Permite acesso para admin ou funcionário
function isAdminOrFuncionario(req, res, next) {
  verificarToken(req, res, () => {
    if (req.usuario.tipo !== 'admin' && req.usuario.tipo !== 'funcionario') {
      return res.status(403).json({ mensagem: 'Acesso restrito a administradores e funcionários.' });
    }
    next();
  });
}

// Verifica se o usuário autenticado é cliente
function isCliente(req, res, next) {
  verificarToken(req, res, () => {
    if (req.usuario.tipo !== 'cliente') {
      return res.status(403).json({ mensagem: 'Acesso restrito a clientes.' });
    }
    next();
  });
}

// Permite acesso tanto para admin quanto para cliente autenticado
function isAutenticado(req, res, next) {
  verificarToken(req, res, next);
}

module.exports = { verificarToken, isAdmin, isFuncionario, isAdminOrFuncionario, isCliente, isAutenticado };
