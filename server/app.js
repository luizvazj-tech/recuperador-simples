import fs from 'node:fs';
import http from 'node:http';
import crypto from 'node:crypto';
import { selic, validarNcm, cnae } from './lib/publicas.js';
import { distribuirNfe, situacaoPr } from './lib/nfe.js';
import { distribuirNfse } from './lib/nfse.js';
import { Erro } from './lib/util.js';
import { criarAutenticacao } from './lib/auth.js';
import { paginaLogin, paginaTroca, paginaConcluir } from './lib/paginas.js';
import { criarArmazem } from './lib/analises.js';

const PAGINA = new URL('../public/index.html', import.meta.url);
const MOTOR = new URL('../public/motor.js', import.meta.url);
const VERSAO = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
const LOCAIS = new Set(['127.0.0.1', 'localhost', '::1']);
const CABECALHOS = {
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self' blob: https://cdnjs.cloudflare.com; connect-src 'self' https://cdnjs.cloudflare.com; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
};

const igual = (a, b) => crypto.timingSafeEqual(crypto.createHash('sha256').update(a).digest(), crypto.createHash('sha256').update(b).digest());

function corpo(req, tipo, limite = 200e3) {
  return new Promise((ok, falha) => {
    if (!String(req.headers['content-type']).startsWith(tipo)) return falha(new Erro('Formato de envio não aceito', 415));
    const partes = []; let n = 0;
    req.on('data', (p) => { n += p.length; if (n > limite) { falha(new Erro('Pedido acima do limite', 413)); req.destroy(); } else partes.push(p); });
    req.on('end', () => ok(Buffer.concat(partes).toString()));
    req.on('error', falha);
  });
}

async function corpoJson(req, limite) {
  const texto = await corpo(req, 'application/json', limite);
  try { return JSON.parse(texto || '{}'); } catch { throw new Erro('JSON inválido', 400); }
}

// Pedido de escrita vindo de outro site é recusado.
const mesmaOrigem = (req) => {
  const o = req.headers.origin;
  if (!o || o === 'null') return [undefined, 'same-origin', 'none'].includes(req.headers['sec-fetch-site']);
  try { return new URL(o).host === req.headers.host; } catch { return false; }
};

export function criarServidor(cfg, { requisitar } = {}) {
  const ocupado = new Set();
  const exclusivo = async (nome, fn) => {
    if (ocupado.has(nome)) throw new Erro('Já existe uma consulta deste tipo em andamento', 409);
    ocupado.add(nome);
    try { return await fn(); } finally { ocupado.delete(nome); }
  };
  const comLogin = !cfg.livre && (cfg.web || cfg.usuarios.size > 0);
  // Sem login, limita o total de consultas para não sobrecarregar as fontes do governo.
  let recentes = [];
  const excedeu = () => {
    const agora = Date.now();
    recentes = recentes.filter((t) => agora - t < 60e3);
    if (recentes.length >= 60) return true;
    recentes.push(agora);
    return false;
  };
  const auth = criarAutenticacao(cfg.usuarios);
  const armazem = criarArmazem(cfg.dados);
  const armazenamento = { tipo: 'arquivo no servidor', persistente: !!cfg.persistente };
  const rotas = {
    'GET /api/status': () => ({ ambiente: cfg.ambiente === '1' ? 'produção' : 'homologação', certificado: !!cfg.certificado, cnpj: cfg.cnpj, versao: VERSAO, acesso: cfg.livre ? 'livre' : comLogin ? 'login' : 'senha', usuarios: cfg.usuarios.size, internet: cfg.web, armazenamento }),
    'GET /api/analises': (_, __, c) => ({ analises: armazem.listar(c.dono), armazenamento, acesso: cfg.livre ? 'livre' : comLogin ? 'login' : 'senha' }),
    'GET /api/analise': (_, u, c) => armazem.obter(c.dono, u.searchParams.get('numero')),
    'POST /api/analises': (b, _, c) => armazem.criar(c.dono, b),
    'DELETE /api/analises': (_, u, c) => armazem.excluir(c.dono, u.searchParams.get('numero')),
    'GET /api/selic': () => selic(cfg, requisitar),
    'GET /api/cnae': (_, u) => cnae(cfg, u.searchParams.get('codigo') || '', requisitar),
    'POST /api/ncm': (b) => validarNcm(cfg, b.codigos, requisitar),
    'POST /api/nfe/capturar': () => exclusivo('nfe', () => distribuirNfe(cfg, {}, requisitar)),
    'POST /api/nfe/situacao': (b) => exclusivo('situacao', () => situacaoPr(cfg, b.chaves, requisitar)),
    'POST /api/nfse/capturar': () => exclusivo('nfse', () => distribuirNfse(cfg, {}, requisitar)),
  };

  return http.createServer(async (req, res) => {
    const responder = (status, dado, tipo = 'application/json; charset=utf-8', extra = {}) => {
      res.writeHead(status, { ...CABECALHOS, ...(cfg.web ? { 'Strict-Transport-Security': 'max-age=31536000' } : {}), ...extra, 'Content-Type': tipo });
      res.end(typeof dado === 'string' ? dado : JSON.stringify(dado));
    };
    try {
      // Contra DNS rebinding: em uso local, só aceita nomes locais.
      const nome = String(req.headers.host || '').replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
      if (LOCAIS.has(cfg.host) && !LOCAIS.has(nome)) return responder(421, { erro: 'Host não aceito' });
      const u = new URL(req.url, 'http://local');
      const HTML = 'text/html; charset=utf-8';
      const ir = (para, extra = {}) => responder(303, '', HTML, { Location: para, ...extra });
      const biscoito = (valor, segundos) => `rs_sessao=${valor}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${segundos}${cfg.web ? '; Secure' : ''}`;
      if (req.method === 'GET' && u.pathname === '/healthz') return responder(200, { ok: true });
      if (req.method !== 'GET' && !mesmaOrigem(req)) return responder(403, { erro: 'Origem não aceita' });
      const sessao = comLogin ? auth.sessao(req) : null;

      if (comLogin && req.method === 'POST' && u.pathname === '/entrar') {
        if (!cfg.usuarios.size) return responder(503, paginaLogin('Acesso ainda não configurado.', false), HTML);
        const f = new URLSearchParams(await corpo(req, 'application/x-www-form-urlencoded'));
        // O último endereço da lista é o acrescentado pelo proxy da hospedagem.
        const origem = cfg.web ? String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() : req.socket.remoteAddress;
        const r = await auth.entrar(f.get('usuario'), f.get('senha'), origem);
        if (r.bloqueado) return responder(429, paginaLogin('Muitas tentativas. Aguarde 15 minutos.'), HTML);
        console.log(JSON.stringify({ evento: r.ok ? 'login' : 'login-recusado', ...(r.ok ? { usuario: r.usuario } : {}), quando: new Date().toISOString() }));
        if (!r.ok) return responder(401, paginaLogin('Usuário ou senha incorretos.'), HTML);
        return ir('/', { 'Set-Cookie': biscoito(r.id, r.segundos) });
      }
      if (comLogin && req.method === 'POST' && u.pathname === '/sair') {
        auth.sair(req);
        return ir('/', { 'Set-Cookie': biscoito('', 0) });
      }
      // Sessão aberta com a senha inicial não alcança a ferramenta nem as consultas.
      if (sessao?.trocar) {
        if (req.method === 'POST' && u.pathname === '/trocar-senha') {
          const f = new URLSearchParams(await corpo(req, 'application/x-www-form-urlencoded'));
          const r = await auth.novaSenha(sessao.usuario, f.get('nova'), f.get('repeticao'));
          if (r.erro) return responder(400, paginaTroca(r.erro), HTML);
          auth.sair(req);
          return responder(200, paginaConcluir(r.linha), HTML, { 'Set-Cookie': biscoito('', 0) });
        }
        if (req.method === 'GET' && (u.pathname === '/' || u.pathname === '/index.html')) return responder(200, paginaTroca(), HTML);
        return responder(403, { erro: 'Troque a senha inicial antes de usar a ferramenta' });
      }
      if (req.method === 'GET' && (u.pathname === '/' || u.pathname === '/index.html')) {
        if (comLogin && !sessao) {
          return cfg.usuarios.size ? responder(200, paginaLogin(), HTML)
            : responder(503, paginaLogin('Acesso ainda não configurado. Defina APP_LOGIN e APP_SENHA no servidor.', false), HTML);
        }
        let html = fs.readFileSync(PAGINA, 'utf8').replace('<meta charset="utf-8">', `<meta charset="utf-8">\n<meta name="rs-servidor" content="${cfg.livre ? 'livre' : comLogin ? 'sessao' : 'senha'}">`);
        const motor = fs.readFileSync(MOTOR, 'utf8');
        html = html.replace('<script src="motor.js"></script>', () => `<script>\n${motor}</script>`);
        if (comLogin) html = html.replace('<header>', '<header>\n<form method="post" action="/sair" style="float:right;margin:0"><button class="sec">Sair</button></form>');
        return responder(200, html, HTML);
      }
      if (!u.pathname.startsWith('/api/')) return responder(404, { erro: 'Não encontrado' });
      if (!cfg.livre && (comLogin ? !sessao : !igual(String(req.headers['x-token'] || ''), cfg.token))) return responder(401, { erro: comLogin ? 'Sessão encerrada: recarregue a página e entre novamente' : 'Senha de acesso ausente ou incorreta' });
      const rota = rotas[`${req.method} ${u.pathname}`];
      if (!rota) return responder(404, { erro: 'Não encontrado' });
      if (cfg.livre && excedeu()) return responder(429, { erro: 'Muitas consultas. Aguarde um minuto.' });
      const dados = req.method === 'POST' ? await corpoJson(req, u.pathname === '/api/analises' ? 2e6 : undefined) : {};
      // Cada análise pertence a quem a criou; sem login, ao conjunto de quem usa o endereço.
      const dono = sessao?.usuario || (cfg.livre ? 'livre' : 'local');
      responder(200, await rota(dados, u, { dono }));
    } catch (e) {
      if (!(e instanceof Erro)) console.error(e);
      responder(e instanceof Erro ? e.status : 500, { erro: e instanceof Erro ? e.message : 'Erro interno; veja o terminal' });
    }
  });
}
