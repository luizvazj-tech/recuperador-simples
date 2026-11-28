import { test } from 'node:test';
import assert from 'node:assert/strict';
await import('../public/motor.js');
const M = globalThis.Motor;
const RBT = 20000000, REC = 2000000;
const ext = (desc, trib, o = {}) => ({ cnpj: '11222333', pa: '09/2026', apuracao: 'a', rpa: REC, rbt12: RBT, rbt12p: null, folha: 'Nenhuma', uf: 'PR', municipio: 'São José dos Pinhais', total: [], ativ: [{ desc, receita: REC, trib: [...trib, trib.reduce((a, b) => a + b, 0)] }], ...o });
const rodar = (o) => M.diagnosticar({ hoje: '2026-11-28', cnpj: '11222333', ...o });
const creditos = (l) => l.filter((a) => a.tipo === 'credito');
const soma = (l) => l.reduce((s, a) => s + a.valor, 0);
const cheio = (a) => M.calcular(a, RBT, REC).trib;
const SERV = (extra) => `Prestação de Serviços, ${extra} - Anexo III`;

test('F1: retenção, exportação e Anexo IV não somam o mesmo valor duas vezes', () => {
  const t = cheio('III');
  const r = creditos(rodar({ extratos: [ext(SERV('com retenção de ISS'), t)] }));
  assert.equal(soma(r), t[7]);
  const x = creditos(rodar({ extratos: [ext('Prestação de Serviços para o exterior - Anexo III', t)] }));
  assert.equal(soma(x), t[2] + t[3] + t[7]);
  const iv = [...cheio('IV')]; iv[4] = 5000;
  assert.equal(soma(creditos(rodar({ extratos: [ext('Prestação de Serviços - Anexo IV', iv)] }))), 5000);
});
test('F2: locação de bens móveis sem ISS está correta; com ISS gera um único crédito', () => {
  const d = 'Locação de bens móveis, exceto para o exterior';
  const certo = M.calcular('III', RBT, REC, ['ISS']).trib;
  assert.deepEqual(rodar({ extratos: [ext(d, certo)] }).filter((a) => ['credito', 'debito'].includes(a.tipo)), []);
  const r = creditos(rodar({ extratos: [ext(d, cheio('III'))] }));
  assert.deepEqual([r.length, soma(r)], [1, cheio('III')[7]]);
});
test('F3: sem a palavra Anexo, deduz pelos valores, analisa o fator r e não afirma crédito', () => {
  const d = 'Prestação de Serviços, exceto para o exterior - Sujeitos ao fator “r”, sem retenção';
  const e = ext(d, cheio('V')), folha = { '112223332026-09': 6000000 };
  const l = rodar({ extratos: [e], folha });
  assert.equal(l.find((a) => /fator r indica/.test(a.titulo)).tipo, 'conferir');
  assert.ok(l.find((a) => /Anexo V deduzido/.test(a.titulo)));
  const semMatch = ext(d, cheio('V').map((v) => v + 100));
  assert.ok(rodar({ extratos: [semMatch], folha }).find((a) => a.semAnexo));
  assert.ok(rodar({ extratos: [semMatch], folha, anexoManual: { '112223332026-09|0': 'V' } }).find((a) => /informado manualmente/.test(a.titulo)));
});
test('F5: transporte interestadual troca o ISS pelo ICMS do Anexo I', () => {
  const d = 'Prestação de serviços de transporte intermunicipal e interestadual de cargas sem substituição tributária de ICMS';
  assert.equal(M.classificar(d).anexo, 'III-T');
  const c = M.calcular('III-T', RBT, REC);
  assert.equal(c.trib[7], 0);
  assert.equal(c.trib[5], Math.round(REC * ((RBT * 0.073 - 594000) / RBT) * 0.34));
  assert.deepEqual(creditos(rodar({ extratos: [ext(d, c.trib)] })), []);
  assert.ok(soma(creditos(rodar({ extratos: [ext(d, cheio('III'))] }))) !== 0 || rodar({ extratos: [ext(d, cheio('III'))] }).some((a) => a.tipo === 'debito'));
});
test('F6: IPI com ISS usa o Anexo II sem ICMS e o ISS do Anexo III', () => {
  const c = M.calcular('II-ISS', RBT, REC), a2 = (RBT * 0.078 - 594000) / RBT;
  assert.equal(c.trib[5], 0); assert.equal(c.trib[7], cheio('III')[7]); assert.equal(c.trib[6], Math.round(REC * a2 * 0.075));
  assert.equal(M.classificar('Atividades com incidência simultânea de IPI e de ISS').anexo, 'II-ISS');
});
const nfe = ({ cfop = '6102', ipi = '', fin = '1', emit = '99888777000100', dest = '11222333000181', ufE = 'SP', ufD = 'PR', id = '' } = {}) => M.lerXml(`<NFe><infNFe Id="NFe${cfop}${fin}${id}"><ide><dhEmi>2026-09-05</dhEmi><tpNF>1</tpNF><finNFe>${fin}</finNFe></ide><emit><CNPJ>${emit}</CNPJ><enderEmit><UF>${ufE}</UF></enderEmit></emit><dest><CNPJ>${dest}</CNPJ><enderDest><UF>${ufD}</UF></enderDest></dest><det><prod><NCM>84713012</NCM><CFOP>${cfop}</CFOP><vProd>1000.00</vProd></prod><imposto><ICMS><ICMS00><orig>0</orig><pICMS>12.00</pICMS></ICMS00></ICMS>${ipi && `<IPI><IPITrib><vIPI>${ipi}</vIPI></IPITrib></IPI>`}</imposto></det></infNFe></NFe>`)[0];
const regra = (o) => ({ tributo: 'ICMS', uf: 'PR', municipio: '', item: '', inicio: '2024-01', fim: '', norma: 'Lei fictícia', conferida: true, ...o });
const difal = (notas, interna = {}) => rodar({ nfe: notas, difalPago: { '2026-09|PR': 20000 }, regras: [regra({ tipo: 'lei_difal' }), regra({ tipo: 'aliquota_interna', percentual: 20, ...interna })] });
test('F4: DIFAL só é crédito com lei e alíquota conferidas e sem ressalvas', () => {
  const t = (l) => l.find((a) => /a maior/.test(a.titulo)).tipo;
  assert.equal(t(difal([nfe()])), 'credito');
  assert.equal(t(difal([nfe()], { conferida: false })), 'conferir');
  assert.equal(t(difal([nfe({ ipi: '50.00' })])), 'conferir');
  assert.equal(t(difal([nfe(), nfe({ cfop: '6202', fin: '4', emit: '11222333000181', dest: '99888777000100', ufE: 'PR', ufD: 'SP' })])), 'conferir');
});
test('F7: ativo imobilizado entra; transferência e outras saídas ficam fora e são avisadas', () => {
  const l = difal([nfe({ cfop: '6551' }), nfe({ cfop: '6152' }), nfe({ cfop: '6949' })]);
  assert.match(l.find((a) => /a maior/.test(a.titulo)).prova, /^1 NF-e/);
  assert.match(l.find((a) => /fora do cálculo/.test(a.titulo)).achado, /6152, 6949/);
});
test('F8: Município com acento casa com a regra sem acento', () => {
  const r = { tipo: 'observacao', tributo: 'ISS', uf: 'PR', municipio: 'SAO JOSE DOS PINHAIS', item: '', norma: 'Lei', conferida: true };
  assert.ok(rodar({ extratos: [ext(SERV('sem retenção'), cheio('III'))], regras: [r] }).some((a) => /tratamento local/.test(a.titulo)));
});
test('F9: início de atividade nunca gera crédito ou débito firme pelo fator r', () => {
  const e = ext('Prestação de Serviços - Sujeitos ao fator “r” - Anexo III', cheio('III'), { rbt12p: RBT + 100 });
  assert.equal(rodar({ extratos: [e], folha: { '112223332026-09': 100000 } }).find((a) => /fator r indica/.test(a.titulo)).tipo, 'conferir');
});
test('Consolidação: origens sobrepostas somam só o menor valor', () => {
  const l = (origem, tributo, principal, comp = '2026-09') => ({ origem, tributo, principal, comp, bucket: 'ok' });
  const r = M.consolidar([l('M4-iss', 'ISS', 300), l('M7-extrato', 'Simples Nacional', 500), l('base', 'PIS', 100, '2026-08'), l('M7-difal', 'ICMS DIFAL', 50)]);
  assert.deepEqual(r.map((x) => x.bucket), ['ok', 'sobre', 'ok', 'ok']);
  const m = M.consolidar([l('M7-extrato', 'ISS', 10), l('M7-extrato', 'ISS', 20), l('M7-notas', 'PIS, Cofins, ISS', 90)]);
  assert.deepEqual(m.map((x) => x.bucket), ['ok', 'ok', 'sobre']);
});
test('Alíquotas modais: 27 UFs, não conferidas, com vigência; só geram "conferir"; regra conferida prevalece', () => {
  const m = M.REGRAS_PADRAO.filter((r) => /^modal-/.test(r.id));
  assert.equal(new Set(m.map((r) => r.uf)).size, 27); assert.equal(M.CAPITAIS.length, 27);
  assert.ok(m.every((r) => !r.conferida && r.inicio && r.norma));
  const base = { nfe: [nfe()], difalPago: { '2026-09|PR': 20000 } };
  const a = rodar({ ...base, regras: [...M.REGRAS_PADRAO, regra({ tipo: 'lei_difal' })] }).find((x) => /a maior/.test(x.titulo));
  assert.equal(a.tipo, 'conferir');
  const b = rodar({ ...base, regras: [...M.REGRAS_PADRAO, regra({ tipo: 'lei_difal' }), regra({ tipo: 'aliquota_interna', percentual: 18 })] }).find((x) => /a maior/.test(x.titulo));
  assert.deepEqual([b.tipo, b.valor], ['credito', 14000]);
});
test('Anotação municipal aparece pelo nome no extrato e pelo código na NFS-e, sem gerar crédito', () => {
  const r = { tipo: 'observacao', tributo: 'ISS', uf: 'PR', municipio: 'São José dos Pinhais', codigo: '4125506', item: '', percentual: 3, texto: 'Alíquota própria', norma: 'Lei municipal', conferida: false };
  const l = rodar({ extratos: [ext(SERV('sem retenção'), cheio('III'))], regras: [r] });
  assert.ok(l.some((a) => /tratamento local/.test(a.titulo))); assert.equal(creditos(l).length, 0);
  const n = { tipo: 'nfse', chave: '1', numero: '1', comp: '2026-09', prest: '11222333000181', valor: 100, codigo: '170101', incid: '4125506', munPrest: '4125506', retido: false, aliquota: null, situacaoIss: 'tributavel', retCP: 0, retIR: 0, retCSLL: 0 };
  assert.match(rodar({ nfse: [n], regras: [r] }).find((a) => /regra municipal/.test(a.titulo)).achado, /Alíquota anotada: 3%/);
});

test('PR: isenção do Simples cita o art. 2º e a alíquota modal aponta a fonte oficial', () => {
  const r = M.REGRAS_PADRAO.find((x) => x.id === 'pr-isencao-icms');
  assert.match(r.norma, /15\.562\/2007, art\. 2º/);
  const pr = M.REGRAS_PADRAO.find((x) => x.id === 'modal-PR');
  assert.deepEqual([pr.percentual, pr.conferida, /sefanet/.test(pr.fonte)], [19.5, false, true]);
});
test('ST excluída no PR: só segmento 21, emitente do PR e a partir de 03/2026', () => {
  assert.ok(M.exclusaoSt('41', '2105300', '2026-03'));
  assert.ok(M.exclusaoSt('41', '21.001.00', '2026-09'));
  for (const a of [['41', '2105300', '2026-02'], ['35', '2105300', '2026-09'], ['41', '1704600', '2026-09'], ['41', '', '2026-09'], ['41', '21', '2026-09']]) assert.equal(M.exclusaoSt(...a), null);
});
test('regras guardadas: atualiza a pré-carregada, preserva a do usuário e a excluída', () => {
  const velha = { ...M.REGRAS_PADRAO[0], norma: 'Lei do Paraná nº 15.562/2007, art. 3º', conferida: true };
  const minha = { id: 'u1', tipo: 'observacao', tributo: 'ISS', norma: 'x' };
  const editada = { ...M.REGRAS_PADRAO.find((x) => x.id === 'modal-SP'), percentual: 12 };
  const l = M.mesclarRegras([velha, minha, editada], ['modal-AC']);
  const a = l.find((x) => x.id === velha.id);
  assert.deepEqual([/art\. 2º/.test(a.norma), a.conferida], [true, false]);
  assert.equal(l.find((x) => x.id === 'u1'), minha);
  assert.equal(l.find((x) => x.id === 'modal-SP').percentual, 12);
  assert.equal(l.some((x) => x.id === 'modal-AC'), false);
  assert.equal(l.length, new Set(l.map((x) => x.id)).size);
});
