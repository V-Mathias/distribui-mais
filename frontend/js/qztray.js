/* QZ Tray – impressao termica silenciosa via ESC/POS
   Requer qz-tray.js carregado antes deste arquivo. */
(function () {
  'use strict';

  var FORMAS = {
    a_vista:             'PIX',
    antecipado_7:        'Boleto 7 dias',
    antecipado_14:       'Boleto 14 dias',
    prazo_21:            'Boleto 21 dias',
    prazo_28:            'Boleto 28 dias',
    fechamento_30:       'Boleto Fechamento',
    condicoes_especiais: 'Cartao de credito'
  };

  var IMPRESSORAS = ['\\\\Rei-do-kit\\EPSON TM-T20', 'EPSON TM-T20X', 'EPSON TM-T20', 'TM-T20X', 'TM-T20'];
  var COLS = 48;

  /* Configuracao da empresa — personalizar por instalacao */
  var EMPRESA = {
    nome:     'REI DO KIT',
    endereco: 'pedidos.reidokit.com.br',
    telefone: '',
    pix:      'reidokit@yahoo.com.br',
    rodape:   'O sabor que voce confia, no kit que voce merece.'
  };

  /* ── Helpers gerais ───────────────────────────────────── */
  function fmt(v) {
    return 'R$' + parseFloat(v || 0).toFixed(2).replace('.', ',');
  }

  function fmtDH(d) {
    if (!d) return '-';
    try {
      return new Date(d).toLocaleString('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        hour: '2-digit', minute: '2-digit',
        day: '2-digit', month: '2-digit', year: 'numeric'
      });
    } catch (e) { return new Date(d).toLocaleString('pt-BR'); }
  }

  function fmtCpf(v) {
    var s = (v || '').replace(/\D/g, '');
    if (s.length === 11) return s.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
    if (s.length === 14) return s.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
    return v || '';
  }

  function proxDiaUtil() {
    var agora = new Date();
    var hora  = parseInt(agora.toLocaleString('pt-BR', {
      timeZone: 'America/Sao_Paulo', hour: 'numeric', hour12: false
    }));
    var d = new Date();
    d.setDate(d.getDate() + (hora < 15 ? 1 : 2));
    while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
    function z(n) { return n < 10 ? '0' + n : '' + n; }
    return z(d.getDate()) + '/' + z(d.getMonth() + 1) + '/' + d.getFullYear();
  }

  /* ── Helpers ESC/POS ──────────────────────────────────── */

  /* Quebra texto em linhas sem cortar palavras no meio */
  function wordWrap(text, maxWidth) {
    if (!text) return [''];
    var words   = String(text).split(' ');
    var lines   = [];
    var current = '';
    for (var i = 0; i < words.length; i++) {
      var word = words[i];
      if (!word) continue;
      /* palavra maior que a linha — força quebra de caractere */
      while (word.length > maxWidth) {
        if (current) { lines.push(current); current = ''; }
        lines.push(word.substring(0, maxWidth));
        word = word.substring(maxWidth);
      }
      if (!word) continue;
      if (!current) {
        current = word;
      } else if (current.length + 1 + word.length <= maxWidth) {
        current += ' ' + word;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
    return lines.length ? lines : [''];
  }

  /* Alinha texto a direita: esquerda + espaços + direita = width chars */
  function rightAlign(left, right, width) {
    left  = String(left  || '');
    right = String(right || '');
    var spaces = width - left.length - right.length;
    if (spaces < 1) {
      /* espaço insuficiente: trunca left */
      left   = left.substring(0, width - right.length - 1);
      spaces = 1;
    }
    return left + new Array(spaces + 1).join(' ') + right;
  }

  /* Centraliza texto na largura dada */
  function centerText(text, width) {
    text = String(text || '');
    if (text.length >= width) return text;
    var pad = Math.floor((width - text.length) / 2);
    return new Array(pad + 1).join(' ') + text;
  }

  /* ── ESC/POS builder ──────────────────────────────────── */
  function buildEscPos(p) {
    var ESC = '\x1B', GS = '\x1D', LF = '\x0A';

    /* comandos de controle */
    var INIT   = ESC + '\x40';           /* inicializar impressora         */
    var CALIGN = ESC + '\x61\x01';       /* alinhar centro                 */
    var LALIGN = ESC + '\x61\x00';       /* alinhar esquerda               */
    var BIG    = GS  + '\x21\x11';       /* dupla largura + dupla altura   */
    var NORM   = GS  + '\x21\x00';       /* tamanho normal                 */
    var BOLD   = ESC + '\x21\x08';       /* negrito                        */
    var UNBOLD = ESC + '\x21\x00';       /* sem negrito                    */
    var CUT    = GS  + '\x56\x00';       /* corte do papel                 */

    /* com texto duplo, a linha cabe metade dos caracteres */
    var COLS_BIG = Math.floor(COLS / 2);

    var buf = [];

    function emit(s) { buf.push(s); }
    function L(s)    { buf.push((s == null ? '' : String(s)) + LF); }
    function sep(c)  { L(new Array(COLS + 1).join(c || '-')); }

    /* ── Inicializar ── */
    emit(INIT);

    /* ════════════ CABECALHO ════════════ */
    emit(CALIGN);
    emit(BIG);
    L(EMPRESA.nome.toUpperCase());
    emit(NORM);
    if (EMPRESA.endereco) {
      wordWrap(EMPRESA.endereco, COLS).forEach(function(l) { L(centerText(l, COLS)); });
    }
    if (EMPRESA.telefone) {
      L(centerText(EMPRESA.telefone, COLS));
    }
    sep('-');

    /* ════════════ IDENTIFICACAO DO PEDIDO ════════════ */
    emit(CALIGN);
    emit(BIG);
    L(centerText('PEDIDO #' + (p.numero_pedido || p.id), COLS_BIG));
    emit(NORM);

    L(centerText(fmtDH(p.criado_em), COLS));

    emit(BIG);
    L(centerText(p.tipo_entrega === 'retirada' ? 'RETIRADA' : 'ENTREGA', COLS_BIG));
    emit(NORM);

    if (p.tipo_entrega !== 'retirada') {
      L(centerText('Previsao: ' + proxDiaUtil(), COLS));
    }
    sep('-');

    /* ════════════ DADOS DO CLIENTE ════════════ */
    emit(LALIGN);
    emit(BOLD);
    L('CLIENTE');
    emit(UNBOLD);

    wordWrap('Nome: ' + (p.cliente_nome || '-'), COLS).forEach(function(l) { L(l); });

    if (p.cliente_cpf_cnpj) L('CPF/CNPJ: ' + fmtCpf(p.cliente_cpf_cnpj));
    if (p.cliente_telefone)  L('Tel: ' + p.cliente_telefone);

    if (p.tipo_entrega !== 'retirada' && p.endereco_entrega) {
      var endEntrega = (p.endereco_entrega || '').replace(/\n/g, ', ').trim();
      wordWrap('End: ' + endEntrega, COLS).forEach(function(l) { L(l); });
    }

    sep('-');

    /* ════════════ ITENS DO PEDIDO ════════════ */
    emit(LALIGN);
    emit(BOLD);
    L('ITENS DO PEDIDO');
    emit(UNBOLD);
    L('');

    (p.itens || []).forEach(function(item) {
      /* quantidade em destaque grande centralizado */
      emit(CALIGN);
      emit(BIG);
      L(centerText(item.quantidade + 'x', COLS_BIG));
      emit(NORM);
      emit(LALIGN);

      /* nome do produto com codigo — sem cortar palavras */
      var nomeProd = (item.nome_produto || '') +
        (item.codigo_produto ? '  (' + item.codigo_produto + ')' : '');
      wordWrap(nomeProd, COLS).forEach(function(l) { L(l); });

      /* observacao do item */
      if (item.observacoes) {
        wordWrap('  Obs: ' + item.observacoes, COLS).forEach(function(l) { L(l); });
      }

      /* unitario e subtotal alinhados */
      L(rightAlign('  Unit: ' + fmt(item.preco_unitario), fmt(item.subtotal), COLS));
      L('');
    });

    sep('=');

    /* ════════════ TOTAIS ════════════ */
    emit(LALIGN);
    if (p.desconto_percentual > 0) {
      L(rightAlign('Subtotal', fmt(p.subtotal), COLS));
      var valorDesc = parseFloat(p.subtotal || 0) - parseFloat(p.total || 0);
      L(rightAlign('Desconto (' + p.desconto_percentual + '%)',
        '-' + fmt(valorDesc), COLS));
    }
    L(rightAlign('Taxa de entrega', fmt(0), COLS));
    sep('=');

    /* TOTAL em texto grande */
    emit(CALIGN);
    emit(BIG);
    L(rightAlign('TOTAL', fmt(p.total), COLS_BIG));
    emit(NORM);
    emit(LALIGN);

    sep('-');

    /* ════════════ FORMA DE PAGAMENTO ════════════ */
    emit(BOLD);
    L('PAGAMENTO');
    emit(UNBOLD);

    var formaLabel = p.forma_pagamento_label || FORMAS[p.forma_pagamento] || p.forma_pagamento || '';
    emit(CALIGN);
    emit(BIG);
    wordWrap(formaLabel.toUpperCase(), COLS_BIG).forEach(function(l) {
      L(centerText(l, COLS_BIG));
    });
    emit(NORM);
    emit(LALIGN);

    if (p.forma_pagamento === 'a_vista' && EMPRESA.pix) {
      L('Chave PIX: ' + EMPRESA.pix);
      L('Envie o comprovante pelo WhatsApp');
    }

    /* ════════════ OBSERVACOES GERAIS ════════════ */
    if (p.observacoes) {
      sep('-');
      emit(BOLD);
      L('OBSERVACOES:');
      emit(UNBOLD);
      wordWrap(p.observacoes, COLS).forEach(function(l) { L(l); });
    }

    sep('=');

    /* ════════════ RODAPE ════════════ */
    emit(CALIGN);
    wordWrap(EMPRESA.rodape, COLS).forEach(function(l) {
      L(centerText(l, COLS));
    });
    sep('-');
    L(centerText('Impresso em: ' + fmtDH(new Date()), COLS));
    L('');
    L('');
    L('');

    emit(CUT);

    return [{ type: 'raw', format: 'plain', data: buf.join('') }];
  }

  /* ── QZ Tray API ──────────────────────────────────────── */
  var QZ_CERT = '-----BEGIN CERTIFICATE-----\n' +
    'MIIDTzCCAjegAwIBAgIUEgfGDjnrR3AYHKBUuyGSwU099hwwDQYJKoZIhvcNAQEL\n' +
    'BQAwNzEgMB4GA1UEAwwXcGVkaWRvcy5yZWlkb2tpdC5jb20uYnIxEzARBgNVBAoM\n' +
    'CjI5MERpZ2l0YWwwHhcNMjYwNjAxMTkyNTM2WhcNMzYwNTI5MTkyNTM2WjA3MSAw\n' +
    'HgYDVQQDDBdwZWRpZG9zLnJlaWRva2l0LmNvbS5icjETMBEGA1UECgwKMjkwRGln\n' +
    'aXRhbDCCASIwDQYJKoZIhvcNAQEBBQADggEPADCCAQoCggEBAN0PcOCySc3a3zya\n' +
    'T1jSLY79tjqMtGDt+llwoHOJCZh++uEigZS1+Fw+qXKMkDbZ/M6crd1pWOKib2RP\n' +
    'OqEnBwbBI3OXsnK9hlmWqJvkyFPZwY1OKImrYJuAjkEgOL3C55U17KkbX5kB72L9\n' +
    '+aELSw7fyWMx0hC2pK6l7g5Gt0x4JEGS5LgrDjVjXn+hU6HbMFQ/AwhwL7Kj9BXH\n' +
    'FckCAOiqBh4IikX/cSIKM0hra1oKt5sIm3S+YBENxT/C+avuL7t96SipvZQPOORW\n' +
    'C1odntRyp3J10RQhabk6b84YCibEgleaMcem7Ih8xg/zbzZbDzYW6owofhbJaeM1\n' +
    '6f5oVEUCAwEAAaNTMFEwHQYDVR0OBBYEFNQxHsoZSAvw/0dV+4dGm+hKihKtMB8G\n' +
    'A1UdIwQYMBaAFNQxHsoZSAvw/0dV+4dGm+hKihKtMA8GA1UdEwEB/wQFMAMBAf8w\n' +
    'DQYJKoZIhvcNAQELBQADggEBAH5+kSsMDgwpNFPL7cjpcNWKQOO0A7+ooS/Dm86u\n' +
    '+A4aH5/wv2PSqwePYp6Yk5gpULZA+mv0WQajUr2/EtAyMbay82aOPHf5JogsvOoR\n' +
    '8vR3K9s+a6uRIwiuMKIu5YhSPcHQkClqaz1jIW0bTLS47/aKS+TEwAtnJyGM+Ms8\n' +
    'QzDlbyrk6JXa7POxvMb5nL7It4o1ULtOGMrcZwdro3lRZ2rSU4GUgHu/ypkfpIVS\n' +
    'KvMf5LyjhysZYT0aeKbec+D2GDvdalq6Y4GP+GDeIg2qU/lsOdOMF6dxhTVq6s1j\n' +
    'dCrK/+s4d5LMnnB5f4FNoYENn3fasCa9dxqhT5QkAlYPto4=\n' +
    '-----END CERTIFICATE-----';

  function qzConnect() {
    if (typeof qz === 'undefined') {
      return Promise.reject(new Error('QZ Tray nao disponivel'));
    }
    qz.security.setCertificatePromise(function(resolve) {
      resolve(QZ_CERT);
    });
    qz.security.setSignatureAlgorithm('SHA512');
    qz.security.setSignaturePromise(async function(toSign) {
      var url = '/api/qz/sign?request=' + encodeURIComponent(toSign);
      var r = await fetch(url, { cache: 'no-store' });
      if (!r.ok) throw new Error('QZ sign HTTP ' + r.status);
      return r.text();
    });
    if (qz.websocket.isActive()) return Promise.resolve();
    return qz.websocket.connect({ retries: 0, delay: 0 });
  }

  function qzFindPrinter() {
    function tryNext(idx) {
      if (idx >= IMPRESSORAS.length) {
        return Promise.reject(new Error('Impressora Epson nao encontrada'));
      }
      return qz.printers.find(IMPRESSORAS[idx])
        .then(function(p) {
          if (!p) throw new Error('vazio');
          return p;
        })
        .catch(function() { return tryNext(idx + 1); });
    }
    return tryNext(0);
  }

  function qzPrint(pedido) {
    return qzConnect()
      .then(qzFindPrinter)
      .then(function(printer) {
        var config = qz.configs.create(printer);
        return qz.print(config, buildEscPos(pedido));
      });
  }

  window.QZTray = {
    isLoaded: function() { return typeof qz !== 'undefined'; },
    connect:  qzConnect,
    print:    qzPrint
  };
}());
