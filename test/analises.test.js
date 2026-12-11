import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { request } from 'node:http';
import { configurar } from '../server/lib/config.js';
import { criarServidor } from '../server/app.js';
import { criarArmazem, limpar } from '../server/lib/analises.js';

// Todos os dados abaixo são fictícios.
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'rs-'));
const doc = (o = {}) => ({ tipo: 'NF-e', ident: '1/1', competencia: '2026-01', situacao: 'ok', detalhe: '', ...o });
const base = () => ({ empresa: 'Empresa Fictícia Ltda.', cnpjRaiz: '11.222.333', documentos: [doc(), doc({ situacao: 'erro', detalhe: 'sem protocolo' })], faltantes: [{ modulo: 'M2', documento: 'Extrato 02/2026', motivo: 'sem extrato', como: 'Portal do Simples' }], resultados: [{ rotulo: 'Total apto', valor: 12345.6, situacao: 'ok' }] });

test('Análises: numera, não reutiliza número, separa por dono e exclui', () => {
  const a = criarArmazem(tmp());
  const x = a.criar('ana', base()), y = a.criar('ana', base()), z = a.criar('bia', base());
  assert.deepEqual([x.numero, y.numero, z.numero], [1, 2, 3]);
  assert.equal(x.codigo, 'AN-0001'); assert.equal(x.documentos, 2); assert.equal(x.invalidos, 1); assert.equal(x.cnpjRaiz, '11222333');
  assert.equal(a.listar('ana').length, 2); assert.equal(a.listar('bia').length, 1);
  assert.throws(() => a.obter('bia', 1), /não encontrada/);
  assert.equal(a.obter('ana', 1).documentos[0].n, 1);
  assert.deepEqual(a.excluir('ana', 1), { excluida: 'AN-0001' });
  assert.throws(() => a.excluir('ana', 1), /não encontrada/);
  assert.throws(() => a.excluir('bia', 2), /não encontrada/);
  assert.equal(a.criar('ana', base()).numero, 4);
});

test('Análises: valida entrada e não guarda conteúdo além do previsto', () => {
  assert.throws(() => limpar(null), /inválida/);
  assert.throws(() => limpar({ documentos: [] }), /ao menos um/);
  const l = limpar({ ...base(), cnpjRaiz: '11222333', xml: '<NFe/>', documentos: [{ ...doc(), xml: '<NFe/>', ident: 'x'.repeat(500), situacao: 'qualquer' }] });
  assert.equal(l.xml, undefined); assert.equal(l.documentos[0].xml, undefined); assert.equal(l.documentos[0].ident.length, 120);
  assert.equal(l.documentos[0].situacao, 'alerta'); assert.equal(l.cnpjRaiz, '11222333'); assert.equal(l.resultados[0].valor, 12346);
  assert.equal(limpar({ ...base(), resultados: [{ rotulo: 'n', valor: 3, unidade: 'quantidade' }, { rotulo: 'v', valor: 5 }] }).resultados[0].unidade, 'quantidade'); assert.equal(limpar(base()).resultados[0].unidade, 'centavos');
  assert.equal(limpar({ ...base(), documentos: Array.from({ length: 4000 }, () => doc()) }).documentos.length, 3000);
});

test('Análises: rotas exigem acesso, aceitam só a mesma origem e mantêm cada usuário isolado', async () => {
  const cfg = configurar({ HOST: '0.0.0.0', APP_LOGIN: 'Ana', APP_SENHA: 'senha-ficticia-123', DATA_DIR: tmp() });
  const s = criarServidor(cfg);
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  const pedir = (caminho, { method = 'GET', headers = {}, corpo } = {}) => new Promise((ok) => {
    const q = request({ port: s.address().port, path: caminho, headers, method }, (r) => { let t = ''; r.on('data', (p) => (t += p)); r.on('end', () => ok({ s: r.statusCode, t, h: r.headers })); });
    q.end(corpo);
  });
  assert.equal((await pedir('/api/analises')).s, 401);
  const e = await pedir('/entrar', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, corpo: 'usuario=ana&senha=senha-ficticia-123' });
  const cookie = e.h['set-cookie'][0].split(';')[0], h = { cookie, 'content-type': 'application/json' };
  assert.equal((await pedir('/api/analises', { method: 'POST', headers: { ...h, origin: 'https://malicioso.example' }, corpo: JSON.stringify(base()) })).s, 403);
  assert.equal((await pedir('/api/analises', { method: 'DELETE', headers: { cookie, origin: 'https://malicioso.example' } })).s, 403);
  const c = await pedir('/api/analises', { method: 'POST', headers: h, corpo: JSON.stringify(base()) });
  assert.equal(c.s, 200); assert.equal(JSON.parse(c.t).usuario, 'ana');
  const l = JSON.parse((await pedir('/api/analises', { headers: { cookie } })).t);
  assert.equal(l.analises.length, 1); assert.equal(l.armazenamento.persistente, false);
  assert.equal(JSON.parse((await pedir('/api/analise?numero=1', { headers: { cookie } })).t).documentos.length, 2);
  assert.equal((await pedir('/api/analises?numero=1', { method: 'DELETE', headers: { cookie } })).s, 200);
  assert.equal((await pedir('/api/analises?numero=1', { method: 'DELETE', headers: { cookie } })).s, 404);
  assert.equal((await pedir('/api/analises', { method: 'POST', headers: h, corpo: JSON.stringify({ ...base(), documentos: [] }) })).s, 400);
  assert.equal(JSON.parse((await pedir('/api/status', { headers: { cookie } })).t).versao.length > 0, true);
  s.close();
});
