import fs from 'node:fs';
import http from 'node:http';
import crypto from 'node:crypto';
import { selic, validarNcm, cnae } from './lib/publicas.js';
import { distribuirNfe, situacaoPr } from './lib/nfe.js';
import { distribuirNfse } from './lib/nfse.js';
import { Erro } from './lib/util.js';

const PAGINA = new URL('../public/index.html', import.meta.url);
const LOCAIS = new Set(['127.0.0.1', 'localhost', '::1']);
const CABECALHOS = {
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self' blob: https://cdnjs.cloudflare.com; connect-src 'self' https://cdnjs.cloudflare.com; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
};

const igual = (a, b) => crypto.timingSafeEqual(crypto.createHash('sha256').update(a).digest(), crypto.createHash('sha256').update(b).digest());

function corpoJson(req) {
  return new Promise((ok, falha) => {
    if (!String(req.headers['content-type']).startsWith('application/json')) return falha(new Erro('Envie JSON', 415));
    const partes = []; let n = 0;
    req.on('data', (p) => { n += p.length; if (n > 200e3) { falha(new Erro('Pedido acima do limite', 413)); req.destroy(); } else partes.push(p); });
    req.on('end', () => { try { ok(JSON.parse(Buffer.concat(partes).toString() || '{}')); } catch { falha(new Erro('JSON inválido', 400)); } });
    req.on('error', falha);
  });
}

export function criarServidor(cfg, { requisitar } = {}) {
  const ocupado = new Set();
  const exclusivo = async (nome, fn) => {
    if (ocupado.has(nome)) throw new Erro('Já existe uma consulta deste tipo em andamento', 409);
    ocupado.add(nome);
    try { return await fn(); } finally { ocupado.delete(nome); }
  };
  const rotas = {
    'GET /api/status': () => ({ ambiente: cfg.ambiente === '1' ? 'produção' : 'homologação', certificado: !!cfg.certificado, cnpj: cfg.cnpj }),
    'GET /api/selic': () => selic(cfg, requisitar),
    'GET /api/cnae': (_, u) => cnae(cfg, u.searchParams.get('codigo') || '', requisitar),
    'POST /api/ncm': (b) => validarNcm(cfg, b.codigos, requisitar),
    'POST /api/nfe/capturar': () => exclusivo('nfe', () => distribuirNfe(cfg, {}, requisitar)),
    'POST /api/nfe/situacao': (b) => exclusivo('situacao', () => situacaoPr(cfg, b.chaves, requisitar)),
    'POST /api/nfse/capturar': () => exclusivo('nfse', () => distribuirNfse(cfg, {}, requisitar)),
  };

  return http.createServer(async (req, res) => {
    const responder = (status, dado, tipo = 'application/json; charset=utf-8') => {
      res.writeHead(status, { ...CABECALHOS, 'Content-Type': tipo });
      res.end(typeof dado === 'string' ? dado : JSON.stringify(dado));
    };
    try {
      // Contra DNS rebinding: em uso local, só aceita nomes locais.
      const nome = String(req.headers.host || '').replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
      if (LOCAIS.has(cfg.host) && !LOCAIS.has(nome)) return responder(421, { erro: 'Host não aceito' });
      const u = new URL(req.url, 'http://local');
      if (req.method === 'GET' && (u.pathname === '/' || u.pathname === '/index.html')) {
        const html = fs.readFileSync(PAGINA, 'utf8').replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="rs-servidor" content="1">');
        return responder(200, html, 'text/html; charset=utf-8');
      }
      if (!u.pathname.startsWith('/api/')) return responder(404, { erro: 'Não encontrado' });
      if (!igual(String(req.headers['x-token'] || ''), cfg.token)) return responder(401, { erro: 'Senha de acesso ausente ou incorreta' });
      const rota = rotas[`${req.method} ${u.pathname}`];
      if (!rota) return responder(404, { erro: 'Não encontrado' });
      const corpo = req.method === 'POST' ? await corpoJson(req) : {};
      responder(200, await rota(corpo, u));
    } catch (e) {
      if (!(e instanceof Erro)) console.error(e);
      responder(e instanceof Erro ? e.status : 500, { erro: e instanceof Erro ? e.message : 'Erro interno; veja o terminal' });
    }
  });
}
