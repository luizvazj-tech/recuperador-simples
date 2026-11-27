import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import https from 'node:https';
import { request } from 'node:http';
import { execFileSync } from 'node:child_process';
import { configurar } from '../server/lib/config.js';
import { criarAutenticacao, lerUsuarios, gerarHash } from '../server/lib/auth.js';
import { selic, validarNcm, cnae, limparCacheNcm } from '../server/lib/publicas.js';
import { distribuirNfe, situacaoPr } from '../server/lib/nfe.js';
import { distribuirNfse } from '../server/lib/nfse.js';
import { requisitar } from '../server/lib/util.js';
import { criarServidor } from '../server/app.js';
import { consultar } from '../scripts/cnpj-simples.js';

// Todos os dados abaixo são fictícios.
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'rs-'));
const base = (extra = {}) => ({ ...configurar({ DATA_DIR: tmp(), CNPJ: '11222333000181', APP_TOKEN: 'senha', AMBIENTE: '2', ...extra }), certificado: {} });
const resp = (texto, status = 200) => async () => ({ status, texto });
const gz = (s) => zlib.gzipSync(s).toString('base64');

test('Selic: converte para centésimos e exclui o mês em curso', async () => {
  const r = await selic(base(), resp(JSON.stringify([{ data: '01/10/2026', valor: '1.07' }, { data: '01/11/2026', valor: '0.87' }])), new Date('2026-11-27T12:00:00-03:00'));
  assert.deepEqual(r.taxas, { '2026-10': 107 });
  await assert.rejects(selic(base(), resp('<html>')), /não é JSON/);
});

test('NCM: vigência e cópia local quando o Siscomex falha', async () => {
  const cfg = base();
  const t = JSON.stringify({ Nomenclaturas: [{ Codigo: '3004.90.99', Descricao: 'Outros', Data_Inicio: '01/04/2022', Data_Fim: '31/12/9999' }] });
  limparCacheNcm();
  const r = await validarNcm(cfg, ['30049099', '00000000'], resp(t));
  assert.equal(r.itens[0].inicio, '2022-04-01'); assert.equal(r.itens[1].encontrado, false);
  limparCacheNcm();
  assert.match((await validarNcm(cfg, ['30049099'], resp('', 500))).origem, /cópia local/);
});

test('CNAE: aceita objeto ou lista', async () => {
  const r = await cnae(base(), '4771-7/01', resp(JSON.stringify([{ id: '4771701', descricao: 'FICTÍCIA' }])));
  assert.equal(r.codigo, '4771701');
});

test('NF-e: baixa, separa resumos e respeita o intervalo de uma hora', async () => {
  const cfg = base(); let pedidos = 0;
  const xml = `<retDistDFeInt><cStat>138</cStat><xMotivo>Documento localizado</xMotivo><ultNSU>000000000000002</ultNSU><maxNSU>000000000000002</maxNSU><loteDistDFeInt><docZip NSU="000000000000001" schema="procNFe_v4.00.xsd">${gz('<nfeProc/>')}</docZip><docZip NSU="000000000000002" schema="resNFe_v1.01.xsd">${gz('<resNFe/>')}</docZip></loteDistDFeInt></retDistDFeInt>`;
  const http = async (_, o) => { pedidos++; assert.match(o.corpo, /<ultNSU>000000000000000<\/ultNSU>/); return { status: 200, texto: xml }; };
  const r = await distribuirNfe(cfg, {}, http, () => 1000);
  assert.equal(r.documentos.length, 1); assert.equal(r.resumos, 1); assert.equal(pedidos, 1);
  await assert.rejects(distribuirNfe(cfg, {}, http, () => 2000), /intervalo/);
  assert.equal(pedidos, 1);
  assert.equal(fs.readdirSync(path.join(cfg.dados, 'xml', cfg.cnpj)).length, 2);
});

test('NF-e: consumo indevido bloqueia nova chamada', async () => {
  const cfg = base();
  const r = await distribuirNfe(cfg, {}, resp('<cStat>656</cStat><xMotivo>Consumo indevido</xMotivo>'), () => 1000);
  assert.match(r.situacao, /656/);
  await assert.rejects(distribuirNfe(cfg, {}, resp(''), () => 2000), /intervalo/);
});

test('SEFA/PR: reconhece cancelamento e recusa chave de outra UF', async () => {
  const pr = '41' + '2201' + '11222333000181' + '65' + '0'.repeat(22);
  const r = await situacaoPr(base(), [pr, '35' + pr.slice(2)], resp('<retConsSitNFe><cStat>101</cStat><xMotivo>Cancelamento homologado</xMotivo></retConsSitNFe>'));
  assert.equal(r.itens[0].cancelada, true); assert.ok(r.itens[1].erro);
});

test('NFS-e: percorre os lotes e guarda o último NSU', async () => {
  const cfg = base(); const urls = [];
  const http = async (u) => { urls.push(u); return urls.length === 1
    ? { status: 200, texto: JSON.stringify({ StatusProcessamento: 'DOCUMENTOS_LOCALIZADOS', LoteDFe: [{ NSU: 5, ChaveAcesso: 'X', TipoDocumento: 'NFSE', ArquivoXml: gz('<NFSe/>') }] }) }
    : { status: 404, texto: JSON.stringify({ StatusProcessamento: 'NENHUM_DOCUMENTO_LOCALIZADO', LoteDFe: [] }) }; };
  const r = await distribuirNfse(cfg, { pausa: 0 }, http);
  assert.equal(r.ultNSU, 5); assert.equal(r.documentos[0].xml, '<NFSe/>');
  assert.match(urls[1], /\/DFe\/5\?cnpjConsulta=11222333000181&lote=true$/);
});

test('mTLS real: apresenta o certificado cliente e exige servidor confiável', async () => {
  const d = tmp(), f = (n) => path.join(d, n);
  const ssl = (...a) => execFileSync('openssl', a, { stdio: 'ignore' });
  ssl('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', f('k.pem'), '-out', f('c.pem'), '-days', '1', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost');
  ssl('pkcs12', '-export', '-inkey', f('k.pem'), '-in', f('c.pem'), '-out', f('c.pfx'), '-passout', 'pass:teste');
  const cert = fs.readFileSync(f('c.pem'));
  const s = https.createServer({ key: fs.readFileSync(f('k.pem')), cert, ca: cert, requestCert: true, rejectUnauthorized: true }, (q, r) => r.end(q.socket.getPeerCertificate().subject.CN));
  await new Promise((ok) => s.listen(0, ok));
  const url = `https://localhost:${s.address().port}/`;
  const cfg = configurar({ CERT_PFX_PATH: f('c.pfx'), CERT_PFX_PASS: 'teste' });
  assert.equal((await requisitar(url, { certificado: { ...cfg.certificado, ca: cert } })).texto, 'localhost');
  await assert.rejects(requisitar(url, { certificado: cfg.certificado }), /Falha de conexão/);
  assert.throws(() => configurar({ CERT_PFX_PATH: f('c.pfx'), CERT_PFX_PASS: 'errada' }), /Certificado/);
  s.close();
});

test('Servidor: exige senha, recusa host estranho e não expõe arquivos', async () => {
  const s = criarServidor({ ...base(), certificado: null });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  const pedir = (caminho, headers = {}, method = 'GET', corpo) => new Promise((ok) => {
    const q = request({ port: s.address().port, path: caminho, headers, method }, (r) => { let t = ''; r.on('data', (p) => (t += p)); r.on('end', () => ok({ s: r.statusCode, t, h: r.headers })); });
    q.end(corpo);
  });
  assert.equal((await pedir('/api/status')).s, 401);
  assert.equal((await pedir('/api/status', { 'x-token': 'senha' })).s, 200);
  assert.equal((await pedir('/', { host: 'malicioso.example' })).s, 421);
  for (const p of ['/.env', '/../.env', '/server/index.js', '/data/estado.json']) assert.equal((await pedir(p)).s, 404);
  const pag = await pedir('/'); assert.match(pag.t, /rs-servidor/); assert.equal(pag.h['access-control-allow-origin'], undefined);
  assert.equal((await pedir('/api/nfe/capturar', { 'x-token': 'senha', 'content-type': 'application/json' }, 'POST', '{}')).s, 409);
  assert.equal((await pedir('/api/nfe/capturar', { 'x-token': 'senha', 'content-type': 'text/plain' }, 'POST', '{}')).s, 415);
  s.close();
});

test('CNPJ: lê datas de opção e exclusão do arquivo Simples', async () => {
  const f = path.join(tmp(), 's.txt');
  fs.writeFileSync(f, '"11222333";"S";"20180101";"00000000";"N";"00000000";"00000000"\n', 'latin1');
  const r = await consultar(f, ['11.222.333/0001-81']);
  assert.equal(r['11222333'].opcao, '01/01/2018'); assert.equal(r['11222333'].exclusao, '');
});

test('Login na internet: bloqueia sem sessão, entra, sai e limita tentativas', async () => {
  const cfg = configurar({ HOST: '0.0.0.0', APP_LOGIN: 'Ana', APP_SENHA: 'senha-ficticia-123', DATA_DIR: tmp(), CERT_PFX_PATH: '/inexistente' });
  assert.equal(cfg.certificado, null);
  const s = criarServidor(cfg);
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  const pedir = (caminho, { method = 'GET', headers = {}, corpo } = {}) => new Promise((ok) => {
    const q = request({ port: s.address().port, path: caminho, headers, method }, (r) => { let t = ''; r.on('data', (p) => (t += p)); r.on('end', () => ok({ s: r.statusCode, t, h: r.headers })); });
    q.end(corpo);
  });
  const form = (usuario, senha, extra = {}) => pedir('/entrar', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', ...extra }, corpo: new URLSearchParams({ usuario, senha }).toString() });
  const fora = await pedir('/');
  assert.match(fora.t, /action="\/entrar"/); assert.doesNotMatch(fora.t, /rs-servidor|demoXml/);
  assert.equal((await pedir('/api/status', { headers: { 'x-token': cfg.token } })).s, 401);
  assert.equal((await pedir('/healthz')).s, 200);
  assert.equal((await form('ana', 'senha-ficticia-123', { origin: 'https://malicioso.example' })).s, 403);
  const ok = await form('ana', 'senha-ficticia-123');
  assert.equal(ok.s, 303);
  const c = ok.h['set-cookie'][0];
  for (const a of ['HttpOnly', 'Secure', 'SameSite=Strict']) assert.match(c, new RegExp(a));
  const cookie = c.split(';')[0];
  assert.match((await pedir('/', { headers: { cookie } })).t, /content="sessao"/);
  assert.equal((await pedir('/api/status', { headers: { cookie } })).s, 200);
  await pedir('/sair', { method: 'POST', headers: { cookie } });
  assert.equal((await pedir('/api/status', { headers: { cookie } })).s, 401);
  const r = await Promise.all(Array.from({ length: 12 }, () => form('ana', 'errada')));
  assert.equal(r.filter((x) => x.s === 401).length, 5);
  assert.equal((await form('ana', 'senha-ficticia-123')).s, 429);
  s.close();
});

test('Login: sem usuário na internet fica bloqueado; hash funciona', async () => {
  const s = criarServidor(configurar({ HOST: '0.0.0.0', APP_LOGIN: 'ana', APP_SENHA: 'curta' }));
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  const r = await fetch(`http://127.0.0.1:${s.address().port}/`);
  assert.equal(r.status, 503); assert.doesNotMatch(await r.text(), /<form/);
  s.close();
  const auth = criarAutenticacao(lerUsuarios({ APP_USERS: `bia:${await gerarHash('outra-senha-ficticia')}` }).usuarios);
  assert.equal((await auth.entrar('bia', 'outra-senha-ficticia', 'x')).ok, true);
  assert.equal((await auth.entrar('bia', 'errada', 'x')).ok, false);
});

test('Senha inicial: só abre a troca; a definitiva vale após o cadastro', async () => {
  const env = { HOST: '0.0.0.0', APP_SENHA_INICIAL: 'inicial-ficticia' };
  const subir = async (e) => {
    const s = criarServidor(configurar(e));
    await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
    const url = `http://127.0.0.1:${s.address().port}`;
    const enviar = (caminho, campos, cookie = '') => fetch(url + caminho, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', cookie }, body: new URLSearchParams(campos).toString() });
    return { s, url, enviar };
  };
  const a = await subir(env);
  const entrada = await a.enviar('/entrar', { usuario: 'Administrador', senha: 'inicial-ficticia' });
  const cookie = entrada.headers.get('set-cookie').split(';')[0];
  const pagina = await (await fetch(a.url, { headers: { cookie } })).text();
  assert.match(pagina, /trocar-senha/); assert.doesNotMatch(pagina, /rs-servidor|demoXml/);
  assert.equal((await fetch(a.url + '/api/status', { headers: { cookie } })).status, 403);
  for (const [nova, repeticao] of [['curta', 'curta'], ['inicial-ficticia', 'inicial-ficticia'], ['aaaaaaaaaaaaaa', 'aaaaaaaaaaaaaa'], ['definitiva-ficticia-9', 'outra-coisa-ficticia']]) {
    assert.equal((await a.enviar('/trocar-senha', { nova, repeticao }, cookie)).status, 400);
  }
  const fim = await a.enviar('/trocar-senha', { nova: 'definitiva-ficticia-9', repeticao: 'definitiva-ficticia-9' }, cookie);
  const linha = (await fim.text()).match(/<textarea[^>]*>([^<]+)<\/textarea>/)[1];
  assert.equal((await fetch(a.url + '/api/status', { headers: { cookie } })).status, 401);
  a.s.close();
  // Com APP_USERS cadastrado, a inicial deixa de funcionar mesmo que continue definida.
  const b = await subir({ ...env, APP_USERS: linha });
  assert.equal((await b.enviar('/entrar', { usuario: 'Administrador', senha: 'inicial-ficticia' })).status, 401);
  const ok = await b.enviar('/entrar', { usuario: 'Administrador', senha: 'definitiva-ficticia-9' });
  assert.equal(ok.status, 303);
  const c2 = ok.headers.get('set-cookie').split(';')[0];
  assert.match(await (await fetch(b.url, { headers: { cookie: c2 } })).text(), /rs-servidor/);
  b.s.close();
});

test('Acesso livre: dispensa login, mantém certificado desligado e limita consultas', async () => {
  const cfg = configurar({ HOST: '0.0.0.0', APP_ACESSO_LIVRE: 'sim', APP_SENHA_INICIAL: 'inicial-ficticia', CERT_PFX_PATH: '/inexistente' });
  assert.equal(cfg.livre, true); assert.equal(cfg.certificado, null);
  assert.equal(configurar({ APP_ACESSO_LIVRE: 'sim' }).livre, false);
  const s = criarServidor(cfg);
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${s.address().port}`;
  const pag = await (await fetch(url)).text();
  assert.match(pag, /content="livre"/); assert.doesNotMatch(pag, /action="\/sair"|action="\/entrar"/);
  assert.equal((await fetch(url + '/api/status')).status, 200);
  assert.equal((await fetch(url + '/api/nfe/capturar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 409);
  assert.equal((await fetch(url + '/api/status', { method: 'POST', headers: { origin: 'https://malicioso.example' } })).status, 403);
  const r = [];
  for (let i = 0; i < 61; i++) r.push((await fetch(url + '/api/status')).status);
  assert.equal(r.at(-1), 429);
  s.close();
});
