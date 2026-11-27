/* Login por usuário e senha, com sessão em memória */
import crypto from 'node:crypto';

const SCRYPT = { N: 16384, r: 8, p: 1 };
const DURACAO = 8 * 36e5;
const JANELA = 15 * 60e3;
export const SENHA_MINIMA = 12;

const derivar = (senha, sal) => new Promise((ok, falha) =>
  crypto.scrypt(String(senha), sal, 32, SCRYPT, (e, h) => (e ? falha(e) : ok(h))));

export async function gerarHash(senha, sal = crypto.randomBytes(16)) {
  return `scrypt$${sal.toString('base64url')}$${(await derivar(senha, sal)).toString('base64url')}`;
}

/* APP_USERS="ana:scrypt$sal$hash;bia:scrypt$sal$hash"  ou  APP_LOGIN + APP_SENHA */
export function lerUsuarios(env) {
  const usuarios = new Map(), avisos = [];
  for (const item of String(env.APP_USERS || '').split(';').map((v) => v.trim()).filter(Boolean)) {
    const i = item.indexOf(':'), nome = item.slice(0, i).trim().toLowerCase(), [alg, sal, hash] = item.slice(i + 1).split('$');
    if (i < 1 || alg !== 'scrypt' || !sal || Buffer.from(hash || '', 'base64url').length !== 32) { avisos.push('Entrada inválida em APP_USERS ignorada'); continue; }
    usuarios.set(nome, { sal: Buffer.from(sal, 'base64url'), hash: Buffer.from(hash, 'base64url') });
  }
  const login = String(env.APP_LOGIN || '').trim().toLowerCase();
  if (login || env.APP_SENHA) {
    if (!login || String(env.APP_SENHA || '').length < SENHA_MINIMA) avisos.push(`APP_LOGIN e APP_SENHA (mínimo de ${SENHA_MINIMA} caracteres) são obrigatórios em conjunto`);
    else {
      const sal = crypto.randomBytes(16);
      usuarios.set(login, { sal, hash: crypto.scryptSync(String(env.APP_SENHA), sal, 32, SCRYPT) });
    }
  }
  return { usuarios, avisos };
}

export function criarAutenticacao(usuarios, agora = () => Date.now()) {
  const sessoes = new Map(), falhas = new Map();
  const falso = { sal: crypto.randomBytes(16), hash: crypto.randomBytes(32) };
  const recentes = (k) => {
    const l = (falhas.get(k) || []).filter((t) => agora() - t < JANELA);
    if (l.length) falhas.set(k, l); else falhas.delete(k);
    return l;
  };
  const cookie = (req) => (String(req.headers.cookie || '').match(/(?:^|;\s*)rs_sessao=([\w-]+)/) || [])[1];

  return {
    async entrar(nome, senha, origem) {
      const n = String(nome || '').trim().toLowerCase().slice(0, 100);
      const chaves = [`u:${n}|${origem}`, 'geral'];
      if (recentes(chaves[0]).length >= 5 || recentes('geral').length >= 100) return { bloqueado: true };
      // A tentativa é contada antes do cálculo, para que pedidos simultâneos não contornem o limite.
      const quando = agora();
      for (const k of chaves) falhas.set(k, [...recentes(k), quando]);
      const u = usuarios.get(n), alvo = u || falso;
      const confere = crypto.timingSafeEqual(await derivar(String(senha || '').slice(0, 200), alvo.sal), alvo.hash);
      if (!u || !confere) return { ok: false };
      falhas.delete(chaves[0]);
      const geral = recentes('geral'), i = geral.indexOf(quando);
      if (i >= 0) geral.splice(i, 1);
      for (const [id, s] of sessoes) if (s.expira < agora()) sessoes.delete(id);
      if (sessoes.size >= 500) sessoes.delete(sessoes.keys().next().value);
      const id = crypto.randomBytes(32).toString('base64url');
      sessoes.set(id, { usuario: n, expira: agora() + DURACAO });
      return { ok: true, id, usuario: n, segundos: DURACAO / 1000 };
    },
    sessao(req) {
      const id = cookie(req), s = id && sessoes.get(id);
      if (!s) return null;
      if (s.expira < agora()) { sessoes.delete(id); return null; }
      return s;
    },
    sair(req) { sessoes.delete(cookie(req)); },
  };
}
