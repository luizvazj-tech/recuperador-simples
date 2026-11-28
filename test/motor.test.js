import { test } from 'node:test';
import assert from 'node:assert/strict';
await import('../public/motor.js');
const M = globalThis.Motor;

const DOM = 'Prestação de Serviços, exceto para o exterior - Não sujeitos ao fator “r” e tributados pelo Anexo III, sem retenção/substituição tributária de ISS, com ISS devido ao próprio Município do estabelecimento';
const FR = (anexo, ret = 'sem') => `Prestação de Serviços, exceto para o exterior - Sujeitos ao fator “r”, ${ret} retenção/substituição tributária de ISS, com ISS devido ao próprio Município do estabelecimento - Anexo ${anexo}`;
const extrato = (o) => {
  const ativ = o.ativ, receita = ativ.reduce((s, a) => s + a.receita, 0);
  return { cnpj: '11222333', pa: '09/2026', apuracao: 'a', rpa: receita, rbt12: 20000000, rbt12p: null, folha: 'Nenhuma', uf: 'PR', municipio: 'CURITIBA', ...o, total: [0, 0, 0, 0, 0, 0, 0, 0, 0] };
};
const ativ = (desc, receita, anexo, rbt = 20000000, excluir = []) => { const r = M.calcular(anexo, rbt, receita, excluir); return { desc, receita, trib: [...r.trib, r.total] }; }; // mesmo formato do extrato
const rodar = (o) => M.diagnosticar({ hoje: '2026-11-28', cnpj: '11222333', ...o });
const nota = ({ comp = '2026-09', valor = '20000.00', ret = '1', aliq = '', cod = '170101', trib = '1', fed = '', incid = '4106902', id = 'N1' } = {}) => M.lerXml(`<?xml version="1.0"?><NFSe xmlns="http://www.sped.fazenda.gov.br/nfse"><infNFSe Id="NFS${id}"><nNFSe>1</nNFSe><cLocIncid>${incid}</cLocIncid><DPS><infDPS><dCompet>${comp}-10</dCompet><cLocEmi>4106902</cLocEmi><prest><CNPJ>11222333000181</CNPJ></prest><serv><locPrest><cLocPrestacao>4106902</cLocPrestacao></locPrest><cServ><cTribNac>${cod}</cTribNac></cServ></serv><valores><vServPrest><vServ>${valor}</vServ></vServPrest><trib><tribMun><tribISSQN>${trib}</tribISSQN><tpRetISSQN>${ret}</tpRetISSQN>${aliq && `<pAliq>${aliq}</pAliq>`}</tribMun><tribFed>${fed}</tribFed></trib></valores></infDPS></DPS></infNFSe></NFSe>`)[0];
const tit = (l, re) => l.find((a) => re.test(a.titulo));

test('Tabelas: repartição soma 100% e alíquota efetiva é contínua entre as faixas 1 a 5', () => {
  const lim = [18000000, 36000000, 72000000, 180000000, 360000000];
  for (const a of ['III', 'IV', 'V']) {
    for (let f = 0; f < 4; f++) assert.ok(Math.abs(M.calcular(a, lim[f], 0).ae - M.calcular(a, lim[f] + 1, 0).ae) < 1e-6, `${a} ${f}`);
    for (const rbt of [10000000, 30000000, 50000000, 100000000, 200000000, 350000000, 400000000]) {
      const r = M.calcular(a, rbt, 1e10);
      assert.ok(Math.abs(r.total / 1e10 - r.ae) < 1e-6, `${a} ${rbt}`);
    }
  }
});
test('Extrato de referência: Anexo III, 1ª faixa', () => {
  assert.deepEqual(M.calcular('III', 147800, 41000).trib, [98, 86, 315, 68, 1068, 0, 0, 824]);
});
test('Teto de 5% do ISS na 5ª faixa', () => {
  const r = M.calcular('III', 300000000, 10000000);
  assert.equal(r.trib[7], 500000); assert.ok(r.ae > 0.1492537);
  assert.ok(Math.abs(r.total - Math.round(10000000 * r.ae)) <= 3);
});
test('Classificação das descrições', () => {
  const c = M.classificar(DOM);
  assert.deepEqual([c.grupo, c.anexo, c.sujeito, c.retido, c.exporta], ['servico', 'III', false, false, false]);
  const d = M.classificar(FR('V', 'com'));
  assert.deepEqual([d.anexo, d.sujeito, d.retido], ['V', true, true]);
  assert.equal(M.classificar('Prestação de Serviços para o exterior - Anexo III').exporta, true);
});
test('Declaração correta não gera crédito nem débito', () => {
  const l = rodar({ extratos: [extrato({ ativ: [ativ(DOM, 2000000, 'III')], folha: '08/2026 1.000,00' })], nfse: [nota()] });
  assert.deepEqual(l.filter((a) => ['credito', 'debito'].includes(a.tipo)), []);
});
test('Fator r: Anexo V com razão de 30% gera crédito pela diferença para o III', () => {
  const e = extrato({ ativ: [ativ(FR('V'), 2000000, 'V')] });
  const a = tit(rodar({ extratos: [e], folha: { '112223332026-09': 6000000 } }), /fator r indica/);
  assert.equal(a.tipo, 'credito');
  assert.equal(a.valor, M.calcular('V', 20000000, 2000000).total - M.calcular('III', 20000000, 2000000).total);
  assert.match(a.base, /5º-J/);
  const b = tit(rodar({ extratos: [extrato({ ativ: [ativ(FR('III'), 2000000, 'III')] })], folha: { '112223332026-09': 1000000 } }), /fator r indica/);
  assert.equal(b.tipo, 'debito');
  assert.equal(tit(rodar({ extratos: [e] }), /fator r sem folha/).tipo, 'conferir');
});
test('Folha lida do extrato considera apenas os 12 meses anteriores', () => {
  assert.equal(M.folhaDoExtrato('09/2025 100,00 08/2026 1.000,00 09/2026 500,00 08/2025 7,00', '2026-09'), 110000);
});
test('ISS retido não segregado e alíquota retida', () => {
  const e = extrato({ ativ: [ativ(DOM, 2000000, 'III')] }), ago = extrato({ pa: '08/2026', ativ: [ativ(DOM, 2000000, 'III')] });
  const l = rodar({ extratos: [ago, e], nfse: [nota({ ret: '2', aliq: '5.00' })] });
  assert.equal(tit(l, /não segregado/).valor, e.ativ[0].trib[7]);
  assert.ok(tit(l, /maior que a efetiva/).valor > 0);
  assert.equal(tit(rodar({ extratos: [e], nfse: [nota({ ret: '2' })] }), /sem alíquota/).tipo, 'conferir');
});
test('Retenção declarada com ISS no DAS e exportação tributada', () => {
  const r = rodar({ extratos: [extrato({ ativ: [ativ(FR('III', 'com'), 2000000, 'III')] })] });
  assert.ok(tit(r, /ISS cobrado no DAS/).valor > 0);
  const x = rodar({ extratos: [extrato({ ativ: [ativ('Prestação de Serviços para o exterior - Anexo III', 2000000, 'III')] })] });
  const a = tit(x, /exportação/); const t = M.calcular('III', 20000000, 2000000).trib;
  assert.equal(a.valor, t[2] + t[3] + t[7]);
});
test('Retenção previdenciária fora do Anexo IV, cancelamento e prescrição', () => {
  const e = extrato({ ativ: [ativ(DOM, 2000000, 'III')] }), n = nota({ fed: '<vRetCP>2200.00</vRetCP>' });
  const a = tit(rodar({ extratos: [e], nfse: [n] }), /retenção previdenciária/);
  assert.deepEqual([a.tipo, a.valor], ['credito', 220000]);
  assert.equal(tit(rodar({ extratos: [e], nfse: [n], nfseCanceladas: new Set(['N1']) }), /previdenciária/), undefined);
  assert.equal(tit(rodar({ hoje: '2032-01-01', extratos: [e], nfse: [n] }), /previdenciária/).tipo, 'prescrito');
});
test('Local do ISS segue a regra geral e as exceções', () => {
  assert.ok(tit(rodar({ nfse: [nota({ incid: '3550308' })] }), /fora do Município/));
  assert.equal(tit(rodar({ nfse: [nota({ incid: '3550308', cod: '070201' })] }), /fora do Município/), undefined);
});
test('NFS-e no padrão ABRASF', () => {
  const [n] = M.lerXml('<CompNfse><Nfse><InfNfse><Numero>7</Numero><CodigoVerificacao>X</CodigoVerificacao><Competencia>2026-09-01</Competencia><Servico><Valores><ValorServicos>100.50</ValorServicos><Aliquota>0.02</Aliquota></Valores><IssRetido>1</IssRetido><ItemListaServico>7.02</ItemListaServico></Servico><PrestadorServico><IdentificacaoPrestador><Cnpj>11222333000181</Cnpj></IdentificacaoPrestador></PrestadorServico></InfNfse></Nfse></CompNfse>');
  assert.deepEqual([n.valor, n.retido, n.aliquota, n.codigo, n.comp], [10050, true, 2, '0702', '2026-09']);
});
const nfe = ({ cfop = '6102', picms = '12.00', orig = '0', emit = '99888777000100', dest = '11222333000181', ufE = 'SP', ufD = 'PR', ncm = '84713012', extra = '', ie = '1' } = {}) => M.lerXml(`<nfeProc><NFe><infNFe Id="NFe${ufE}${cfop}${emit}"><ide><dhEmi>2026-09-05T10:00:00-03:00</dhEmi><tpNF>1</tpNF><tpAmb>1</tpAmb></ide><emit><CNPJ>${emit}</CNPJ><CRT>1</CRT><enderEmit><UF>${ufE}</UF></enderEmit></emit><dest><CNPJ>${dest}</CNPJ><indIEDest>${ie}</indIEDest><enderDest><UF>${ufD}</UF></enderDest></dest><det nItem="1"><prod><NCM>${ncm}</NCM><CFOP>${cfop}</CFOP><vProd>1000.00</vProd><indTot>1</indTot></prod><imposto><ICMS><ICMS00><orig>${orig}</orig><pICMS>${picms}</pICMS></ICMS00></ICMS>${extra}</imposto></det></infNFe></NFe></nfeProc>`)[0];
const regra = (o) => ({ tributo: 'ICMS', uf: 'PR', municipio: '', item: '', inicio: '2024-01', fim: '', norma: 'Lei fictícia', conferida: true, ...o });
test('DIFAL: base simples, base dupla, ST excluída e conciliação com o recolhido', () => {
  const regras = [regra({ tipo: 'lei_difal' }), regra({ tipo: 'aliquota_interna', percentual: 20 })];
  const l = rodar({ nfe: [nfe(), nfe({ cfop: '6403' })], regras, difalPago: { '2026-09|PR': 10000 } });
  assert.deepEqual([tit(l, /a maior/).tipo, tit(l, /a maior/).valor], ['credito', 2000]);
  const d = rodar({ nfe: [nfe()], regras: [regras[0], regra({ tipo: 'aliquota_interna', percentual: 20, baseDupla: true })] });
  assert.equal(tit(d, /informe o valor/).valor, 10000);
  const s = rodar({ nfe: [nfe()], regras: [] });
  assert.ok(tit(s, /lei estadual não cadastrada/)); assert.ok(tit(s, /alíquota interna não cadastrada/));
  assert.equal(M.aliquotaInterestadual({ orig: '0' }, 'SP', 'BA').p, 7);
  assert.equal(M.aliquotaInterestadual({ orig: '0' }, 'BA', 'SP').p, 12);
  assert.equal(M.aliquotaInterestadual({ orig: '1' }, 'SP', 'PR').p, 4);
});
test('DIFAL destacado em venda de optante a não contribuinte', () => {
  const l = rodar({ nfe: [nfe({ emit: '11222333000181', dest: '55444333000122', ufE: 'PR', ufD: 'SP', ie: '9', extra: '<ICMSUFDest><vICMSUFDest>60.00</vICMSUFDest></ICMSUFDest>' })] });
  assert.equal(tit(l, /não contribuinte/).valor, 6000);
});
test('Isenção do Paraná até R$ 360 mil: conferida gera crédito; não conferida, conferir', () => {
  const t = [550, 350, 1274, 276, 4150, 3400, 0, 0];
  const e = extrato({ ativ: [{ desc: 'Revenda de mercadorias, exceto para o exterior - Sem substituição tributária', receita: 250000, trib: t }] });
  const a = tit(rodar({ extratos: [e] }), /ICMS acima/);
  assert.deepEqual([a.tipo, a.valor], ['conferir', 3400]);
  assert.equal(tit(rodar({ extratos: [e], regras: [{ ...M.REGRAS_PADRAO[0], conferida: true }] }), /ICMS acima/).tipo, 'credito');
  assert.equal(tit(rodar({ extratos: [{ ...e, rbt12: 40000000 }] }), /ICMS acima/), undefined);
});
test('XML malformado é recusado', () => { assert.throws(() => M.lerXml('<a><b></a>')); });
