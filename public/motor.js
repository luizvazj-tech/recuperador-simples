/* Motor de apuração e diagnóstico: serviços, DIFAL e regras locais. Valores em centavos.
   Funciona no navegador (window.Motor) e no Node (testes). */
(function (raiz) {
'use strict';

const TRIB = ['IRPJ', 'CSLL', 'Cofins', 'PIS', 'CPP', 'ICMS', 'IPI', 'ISS'];
const LIM = [18000000, 36000000, 72000000, 180000000, 360000000, 480000000];
// LC 123/2006, Anexos III, IV e V (redação da LC 155/2016): [alíquota nominal %, parcela a deduzir]
const AL = {
  III: [[6, 0], [11.2, 936000], [13.5, 1764000], [16, 3564000], [21, 12564000], [33, 64800000]],
  IV: [[4.5, 0], [9, 810000], [10.2, 1242000], [14, 3978000], [22, 18378000], [33, 82800000]],
  V: [[15.5, 0], [18, 450000], [19.5, 990000], [20.5, 1710000], [23, 6210000], [30.5, 54000000]],
};
// Repartição na ordem de TRIB, em %.
const R = (irpj, csll, cof, pis, cpp, iss) => [irpj, csll, cof, pis, cpp, 0, 0, iss];
const REP = {
  III: [R(4, 3.5, 12.82, 2.78, 43.4, 33.5), R(4, 3.5, 14.05, 3.05, 43.4, 32), R(4, 3.5, 13.64, 2.96, 43.4, 32.5), R(4, 3.5, 13.64, 2.96, 43.4, 32.5), R(4, 3.5, 12.82, 2.78, 43.4, 33.5), R(35, 15, 16.03, 3.47, 30.5, 0)],
  IV: [R(18.8, 15.2, 17.67, 3.83, 0, 44.5), R(19.8, 15.2, 20.55, 4.45, 0, 40), R(20.8, 15.2, 19.73, 4.27, 0, 40), R(17.8, 19.2, 18.9, 4.1, 0, 40), R(18.8, 19.2, 18.08, 3.92, 0, 40), R(53.5, 21.5, 20.55, 4.45, 0, 0)],
  V: [R(25, 15, 14.1, 3.05, 28.85, 14), R(23, 15, 14.1, 3.05, 27.85, 17), R(24, 15, 14.92, 3.23, 23.85, 19), R(21, 15, 15.74, 3.41, 23.85, 21), R(23, 12.5, 14.1, 3.05, 23.85, 23.5), R(35, 15.5, 16.44, 3.56, 29.5, 0)],
};
// 5ª faixa com ISS efetivo acima de 5%: redistribuição do excedente (percentuais sobre alíquota efetiva - 5%).
const TETO = { III: [6.02, 5.26, 19.28, 4.18, 65.26], IV: [31.33, 32, 30.13, 6.54, 0] };
// Anexo I: usado somente para o ICMS das regras estaduais.
const AL1 = [[4, 0], [7.3, 594000], [9.5, 1386000], [10.7, 2250000], [14.3, 8730000]], ICMS1 = [34, 34, 33.5, 33.5, 33.5];

const faixaDe = (rbt) => LIM.findIndex((l) => rbt <= l);
const efetiva = (tab, f, rbt) => (rbt > 0 ? (rbt * tab[f][0] / 100 - tab[f][1]) / rbt : tab[f][0] / 100);
// Anexo II (LC nº 155/2016): usado somente na atividade com IPI e ISS simultâneos (art. 18, § 4º, VI).
const AL2 = [[4.5, 0], [7.8, 594000], [10, 1386000], [11.2, 2250000], [14.7, 8550000]], REP2 = [5.5, 3.5, 11.51, 2.49, 37.5, 32, 7.5, 0];
/* Anexos III a V e dois compostos: 'III-T' (transporte e comunicação, § 5º-E) e 'II-ISS' (§ 4º, VI). */
function calcular(anexo, rbt, receita, excluir = []) {
  if (anexo === 'III-T' || anexo === 'II-ISS') {
    const f = faixaDe(rbt), iii = calcular('III', rbt, 0);
    if (f < 0 || f > 4 || !iii) return null;
    let ae, partes;
    if (anexo === 'III-T') {
      const icms = efetiva(AL1, f, rbt) * ICMS1[f] / 100;
      partes = REP.III[f].map((p, i) => (i === 7 ? 0 : i === 5 ? icms : iii.ae * p / 100));
    } else {
      const a2 = efetiva(AL2, f, rbt);
      partes = REP2.map((p, i) => (i === 7 ? iii.iss : i === 5 ? 0 : a2 * p / 100));
    }
    ae = partes.reduce((a, b) => a + b, 0);
    const trib = partes.map((p, i) => (excluir.includes(TRIB[i]) ? 0 : Math.round(receita * p + 1e-7)));
    return { anexo, faixa: f + 1, ae, iss: partes[7], trib, total: trib.reduce((a, b) => a + b, 0) };
  }
  const f = faixaDe(rbt);
  if (!AL[anexo] || f < 0) return null;
  const ae = efetiva(AL[anexo], f, rbt);
  let partes = REP[anexo][f].map((p) => ae * p / 100);
  if (TETO[anexo] && f === 4 && partes[7] > 0.05) {
    const sobra = ae - 0.05, t = TETO[anexo];
    partes = [sobra * t[0] / 100, sobra * t[1] / 100, sobra * t[2] / 100, sobra * t[3] / 100, sobra * t[4] / 100, 0, 0, 0.05];
  }
  const trib = partes.map((p, i) => (excluir.includes(TRIB[i]) ? 0 : Math.round(receita * p + 1e-7)));
  return { anexo, faixa: f + 1, ae, iss: partes[7], trib, total: trib.reduce((a, b) => a + b, 0) };
}

function classificar(desc) {
  const d = String(desc).replace(/\s+/g, ' ');
  const exporta = /para o exterior/i.test(d.replace(/exceto para o exterior/gi, ''));
  const anexos = [...d.matchAll(/Anexo (III|IV|V)\b/g)].map((m) => m[1]);
  const locacao = /loca[çc][ãa]o de bens m[óo]veis/i.test(d);
  const transporte = /transporte[^-]*(interestadual|intermunicipal)|(interestadual|intermunicipal)[^-]*transporte|servi[çc]os? de comunica[çc][ãa]o/i.test(d);
  const ipiIss = /IPI e (de )?ISS|incid[êe]ncia simult[âa]nea/i.test(d);
  const grupo = ipiIss ? 'ipi-iss' : transporte ? 'transporte' : /^Revenda/i.test(d) ? 'revenda' : /^Venda de mercadorias industrializadas/i.test(d) ? 'industria' : locacao ? 'locacao' : /servi[çc]|advocat|cont[áa]b/i.test(d) || anexos.length ? 'servico' : 'outro';
  const sujeito = /fator.{0,5}r/i.test(d) ? !/n[ãa]o sujeitos ao fator/i.test(d) : null;
  return {
    grupo, anexo: grupo === 'transporte' ? 'III-T' : grupo === 'ipi-iss' ? 'II-ISS' : new Set(anexos).size === 1 ? anexos[0] : grupo === 'locacao' ? 'III' : null, sujeito, exporta,
    comSt: /com substitui[^,]*ICMS|substitui[çc][ãa]o tribut[áa]ria de ICMS/i.test(d) && !/sem substitui/i.test(d),
    retido: /com reten[çc][ãa]o/i.test(d),
    fixo: /valor fixo/i.test(d) && !/sem valor fixo/i.test(d),
    outroMunicipio: /outro\(?s?\)? Munic/i.test(d),
    beneficio: /isen[çc][ãa]o|redu[çc][ãa]o/i.test(d) && !/sem isen/i.test(d),
    semSt: /sem substitui/i.test(d) && !/com substitui/i.test(d),
  };
}

/* ---------- XML ---------- */
const desescapar = (s) => s.replace(/&(lt|gt|quot|apos|amp|#x?[0-9a-fA-F]+);/g, (m, e) => (e[0] === '#' ? String.fromCodePoint(parseInt(e.replace(/^#x/i, '0x').replace('#', ''))) : { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' }[e]));
function arvore(texto) {
  const s = String(texto).replace(/<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE[^>]*>/g, '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, c) => c.replace(/&/g, '&amp;').replace(/</g, '&lt;'));
  const topo = { n: '', a: '', c: [], t: '' }, pilha = [topo];
  const re = /<(\/?)([^\s/>]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  for (let m; (m = re.exec(s));) {
    const atual = pilha[pilha.length - 1];
    if (m[5] !== undefined) { atual.t += desescapar(m[5]); continue; }
    const nome = m[2].replace(/^.*:/, '');
    if (m[1]) { if (pilha.length < 2 || atual.n !== nome) throw new Error('XML malformado'); pilha.pop(); continue; }
    const no = { n: nome, a: m[3], c: [], t: '' };
    atual.c.push(no);
    if (!m[4]) pilha.push(no);
  }
  if (pilha.length !== 1 || !topo.c.length) throw new Error('XML malformado');
  return topo;
}
function achar(no, nome, out = []) { if (!no) return out; for (const f of no.c) { if (f.n === nome) out.push(f); achar(f, nome, out); } return out; }
const um = (no, nome) => achar(no, nome)[0] || null;
const filho = (no, ...nomes) => nomes.reduce((x, n) => x?.c.find((f) => f.n === n) || null, no);
const val = (no, ...nomes) => filho(no, ...nomes)?.t.trim() || '';
const busca = (no, nome) => um(no, nome)?.t.trim() || '';
const atributo = (no, n) => no?.a.match(new RegExp(`\\b${n}\\s*=\\s*["']([^"']*)`))?.[1] || '';
const doc = (s) => String(s || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
const cent = (s) => Math.round((parseFloat(s) || 0) * 100);
const num = (s) => (s === '' || s == null ? null : parseFloat(s));

function lerNacional(x) {
  return achar(x, 'infNFSe').map((inf) => {
    const dps = um(inf, 'infDPS'), serv = filho(dps, 'serv'), vals = filho(dps, 'valores'), mun = filho(vals, 'trib', 'tribMun'), fed = filho(vals, 'trib', 'tribFed');
    const ret = val(mun, 'tpRetISSQN'), trib = val(mun, 'tribISSQN');
    return {
      tipo: 'nfse', leiaute: 'nacional', chave: atributo(inf, 'Id').replace(/^NFS/, ''), numero: val(inf, 'nNFSe'),
      comp: (val(dps, 'dCompet') || val(dps, 'dhEmi')).slice(0, 7), prest: doc(busca(filho(dps, 'prest'), 'CNPJ') || busca(filho(inf, 'emit'), 'CNPJ')),
      toma: doc(busca(filho(dps, 'toma'), 'CNPJ') || busca(filho(dps, 'toma'), 'CPF')),
      valor: cent(val(vals, 'vServPrest', 'vServ')), deducao: cent(busca(vals, 'vDR') || busca(filho(inf, 'valores'), 'vCalcDR')),
      retido: ret === '2' || ret === '3', situacaoIss: { 2: 'imune', 3: 'exportacao', 4: 'nao-incidencia' }[trib] || 'tributavel',
      aliquota: num(val(inf, 'valores', 'pAliqAplic') || val(mun, 'pAliq')), codigo: busca(serv, 'cTribNac'),
      munPrest: val(dps, 'cLocEmi'), localPrest: busca(filho(serv, 'locPrest'), 'cLocPrestacao'), incid: val(inf, 'cLocIncid'),
      retCP: cent(val(fed, 'vRetCP')), retIR: cent(val(fed, 'vRetIRRF')), retCSLL: cent(val(fed, 'vRetCSLL')), cancelada: false,
    };
  });
}
function lerAbrasf(x) {
  const comps = achar(x, 'CompNfse'), blocos = comps.length ? comps : achar(x, 'Nfse');
  return blocos.map((b) => {
    const inf = um(b, 'InfNfse');
    if (!inf) return null;
    const serv = um(inf, 'Servico'), v = um(serv, 'Valores'), exig = busca(serv, 'ExigibilidadeISS');
    const prest = doc(busca(um(inf, 'PrestadorServico') || um(inf, 'Prestador') || um(inf, 'DeclaracaoPrestacaoServico'), 'Cnpj') || busca(um(inf, 'Prestador'), 'Cnpj'));
    let aliq = num(busca(v, 'Aliquota') || busca(um(inf, 'ValoresNfse'), 'Aliquota'));
    if (aliq !== null && aliq > 0 && aliq < 0.1) aliq *= 100; // alguns municípios informam em fração
    const munPrest = busca(um(inf, 'PrestadorServico') || um(inf, 'OrgaoGerador'), 'CodigoMunicipio');
    return {
      tipo: 'nfse', leiaute: 'abrasf', chave: `${prest}-${busca(inf, 'CodigoVerificacao')}-${val(inf, 'Numero')}`, numero: val(inf, 'Numero'),
      comp: (busca(inf, 'Competencia') || val(inf, 'DataEmissao')).slice(0, 7), prest,
      toma: doc(busca(um(inf, 'TomadorServico') || um(inf, 'Tomador'), 'Cnpj')),
      valor: cent(busca(v, 'ValorServicos')), deducao: cent(busca(v, 'ValorDeducoes')),
      retido: (busca(serv, 'IssRetido') || busca(v, 'IssRetido')) === '1',
      situacaoIss: { 2: 'nao-incidencia', 3: 'isento', 4: 'exportacao', 5: 'imune' }[exig] || 'tributavel', aliquota: aliq,
      codigo: busca(serv, 'ItemListaServico').replace(/\D/g, '').padStart(4, '0'), munPrest, localPrest: busca(serv, 'CodigoMunicipio'),
      incid: busca(serv, 'MunicipioIncidencia'), retCP: cent(busca(v, 'ValorInss')), retIR: cent(busca(v, 'ValorIr')), retCSLL: cent(busca(v, 'ValorCsll')),
      cancelada: !!um(b, 'NfseCancelamento'),
    };
  }).filter(Boolean);
}
function lerNfe(x) {
  return achar(x, 'infNFe').map((inf) => {
    const ide = filho(inf, 'ide'), emit = filho(inf, 'emit'), dest = filho(inf, 'dest'), chave = atributo(inf, 'Id').replace(/^NFe/, '');
    const prot = achar(x, 'infProt').find((p) => val(p, 'chNFe') === chave);
    return {
      tipo: 'nfe', chave, comp: (val(ide, 'dhEmi') || val(ide, 'dEmi')).slice(0, 7), data: (val(ide, 'dhEmi') || val(ide, 'dEmi')).slice(0, 10),
      tpNF: val(ide, 'tpNF'), fin: val(ide, 'finNFe'), amb: val(ide, 'tpAmb'), status: prot ? val(prot, 'cStat') : '',
      emit: doc(val(emit, 'CNPJ') || val(emit, 'CPF')), ufEmit: val(emit, 'enderEmit', 'UF'), crt: val(emit, 'CRT'),
      dest: doc(val(dest, 'CNPJ') || val(dest, 'CPF')), ufDest: val(dest, 'enderDest', 'UF'), indIE: val(dest, 'indIEDest'),
      itens: inf.c.filter((f) => f.n === 'det').map((det) => {
        const p = filho(det, 'prod'), imp = filho(det, 'imposto'), icms = filho(imp, 'ICMS')?.c[0], uf = filho(imp, 'ICMSUFDest');
        return {
          ncm: val(p, 'NCM'), cfop: val(p, 'CFOP'), desc: val(p, 'xProd'), orig: val(icms, 'orig'), cst: val(icms, 'CST'), csosn: val(icms, 'CSOSN'),
          pIcms: num(val(icms, 'pICMS')), valor: val(p, 'indTot') === '0' ? 0 : cent(val(p, 'vProd')) - cent(val(p, 'vDesc')) + cent(val(p, 'vFrete')) + cent(val(p, 'vSeg')) + cent(val(p, 'vOutro')) + cent(val(imp, 'IPI', 'IPITrib', 'vIPI')),
          ipi: cent(val(imp, 'IPI', 'IPITrib', 'vIPI')),
          ufDestIcms: cent(val(uf, 'vICMSUFDest')) + cent(val(uf, 'vFCPUFDest')),
        };
      }),
    };
  });
}
/* Retorna a lista de documentos reconhecidos no XML. */
function lerXml(texto) {
  const x = arvore(String(texto).replace(/^﻿/, ''));
  if (um(x, 'infNFSe')) return lerNacional(x);
  if (um(x, 'InfNfse')) return lerAbrasf(x);
  if (um(x, 'infNFe')) return lerNfe(x);
  // Evento de cancelamento da NFS-e nacional.
  const ev = um(x, 'infPedReg');
  if (ev && ['e101101', 'e105102'].some((e) => um(ev, e))) return [{ tipo: 'nfse-cancelamento', chave: busca(ev, 'chNFSe') }];
  return [];
}

/* ---------- apoio ---------- */
const brl = (c) => 'R$ ' + (c / 100).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const pct = (f) => (f * 100).toFixed(4).replace('.', ',') + '%';
const compDe = (pa) => pa.slice(3) + '-' + pa.slice(0, 2);
const anterior = (comp, n = 1) => { const [y, m] = comp.split('-').map(Number), d = new Date(Date.UTC(y, m - 1 - n, 1)); return d.toISOString().slice(0, 7); };
const limite = (comp) => { const [y, m] = comp.split('-').map(Number), d = new Date(Date.UTC(y, m, 20)); while ([0, 6].includes(d.getUTCDay())) d.setUTCDate(d.getUTCDate() + 1); d.setUTCFullYear(d.getUTCFullYear() + 5); return d.toISOString().slice(0, 10); };
const TOL = 3;

/* Folha dos 12 meses anteriores, quando o extrato a detalha por mês. */
function folhaDoExtrato(texto, comp) {
  const pares = [...String(texto || '').matchAll(/(\d{2})\/(\d{4})\s+(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2})/g)];
  if (!pares.length) return null;
  const ini = anterior(comp, 12);
  let t = 0;
  for (const [, m, y, v] of pares) { const k = `${y}-${m}`; if (k >= ini && k < comp) t += Math.round(parseFloat(v.replace(/\./g, '').replace(',', '.')) * 100); }
  return t;
}

const NO_LOCAL = ['0305', '0702', '0719', '1414', '0704', '0705', '0709', '0710', '0711', '0712', '0716', '0717', '0718', '1101', '1102', '1104', '1705', '1710'];
const foraDoEstabelecimento = (cod) => { const s = cod.slice(0, 4), item = cod.slice(0, 2); return NO_LOCAL.includes(s) || (item === '12' && s !== '1213') || item === '16' || item === '20'; };
const NO_TOMADOR = ['0422', '0423', '0509', '1501', '1509'];

/* CFOP do remetente que indicam aquisição de mercadoria ou bem: vendas (6101 a 6129), 6402 não entra (ST) e venda de ativo (6551). */
const aquisicao = (cfop) => /^61(0\d|1\d|2\d)$/.test(cfop) || cfop === '6551';
const SUL_SUDESTE = ['PR', 'SC', 'RS', 'SP', 'RJ', 'MG'];
function aliquotaInterestadual(item, ufO, ufD) {
  if (item.pIcms > 0 && [4, 7, 12].includes(item.pIcms)) return { p: item.pIcms, origem: 'destacada na nota' };
  if (['1', '2', '3', '8'].includes(item.orig)) return { p: 4, origem: 'presumida pela origem importada' };
  return { p: SUL_SUDESTE.includes(ufO) && !SUL_SUDESTE.includes(ufD) ? 7 : 12, origem: 'presumida pelas UF de origem e destino' };
}

const REGRAS_PADRAO = [{
  id: 'pr-isencao-icms', tipo: 'isencao', tributo: 'ICMS', uf: 'PR', municipio: '', item: '', percentual: 100, rbtMin: 0, rbtMax: 36000000,
  inicio: '2018-01', fim: '', anexos: ['I', 'II'],
  norma: 'Lei do Paraná nº 15.562/2007, art. 2º; RICMS/PR (Decreto nº 7.871/2017), Anexo XI, art. 3º',
  fonte: 'https://atendimento.fazenda.pr.gov.br/sacsefa/portal/assuntosReferente/46', conferida: false,
}];
/* Alíquota modal interna por UF, coletada em fontes SECUNDÁRIAS em 28/11/2026 e não conferida em fonte oficial.
   A vigência começa no primeiro mês integral indicado (a data mais recente quando as fontes divergem). */
const FONTE_ALIQ = 'https://www.barbieriadvogados.com/tabela-icms-2026/';
const MODAIS = [
  ['AC', 19, '2023-04', 'LC nº 55/1997, art. 18, I (LC nº 422/2022)'], ['AL', 20.5, '2026-04', 'Lei nº 5.900/1996, art. 17, I, "b" (Lei nº 9.776/2025)', 'Há adicional de fundo de combate à pobreza em hipóteses específicas, não incluído.'],
  ['AM', 20, '2023-04', 'LC nº 19/1997, art. 12, I, "b" (LCs nº 242/2022 e nº 244/2023)'], ['AP', 18, '2016-01', 'Lei nº 400/1997, art. 37, III, "i" (Lei nº 1.949/2015)'],
  ['BA', 20.5, '2024-03', 'Lei nº 7.014/1996, art. 15, I (Lei nº 14.629/2023)'], ['CE', 20, '2024-01', 'Lei nº 12.670/1996, art. 44, I, "c" (Lei nº 18.305/2023)'],
  ['DF', 20, '2024-02', 'Lei nº 1.254/1996, art. 18, II, "c" (Lei nº 7.326/2023)'], ['ES', 17, '2016-01', 'Lei nº 7.000/2001, art. 20, I'],
  ['GO', 19, '2024-04', 'Lei nº 11.651/1991, art. 27, I (Lei nº 22.460/2023)'], ['MA', 23, '2025-03', 'Lei nº 7.799/2002, art. 23, III (Lei nº 12.426/2024)'],
  ['MG', 18, '2016-01', 'RICMS/MG (Decreto nº 48.589/2023), Anexo I, item 7.1'], ['MS', 17, '2016-01', 'Lei nº 1.810/1997, art. 41, III, "a" (Lei nº 3.477/2007)'],
  ['MT', 17, '2020-01', 'Lei nº 7.098/1998, art. 14, I'], ['PA', 19, '2024-04', 'Lei nº 5.530/1989, art. 12, VII (Lei nº 9.755/2022)', 'Fontes divergem quanto ao início da vigência.'],
  ['PB', 20, '2024-01', 'Lei nº 6.379/1996, art. 11, I (Lei nº 12.788/2023)'], ['PE', 20.5, '2024-01', 'Lei nº 15.730/2016, art. 15, VII', 'Conferir o número da lei alteradora.'],
  ['PI', 22.5, '2025-04', 'Lei nº 4.257/1989, art. 23, I, "c" (Lei nº 8.558/2024)'], ['PR', 19.5, '2024-04', 'Lei nº 11.580/1996, art. 14, VIII (Lei nº 21.850/2023)'],
  ['RJ', 22, '2024-04', 'Lei nº 2.657/1996, art. 14, I (Lei nº 10.253/2023); LC nº 210/2023', '20% mais 2 pontos do FECP, com exceções.'], ['RN', 20, '2025-04', 'Lei nº 6.968/1996, art. 27, I, "a" (Lei nº 11.999/2024)'],
  ['RO', 19.5, '2024-02', 'Lei nº 688/1996, art. 27, I, "c" (Lei nº 5.634/2023)'], ['RR', 20, '2023-04', 'Lei nº 59/1993, art. 32, I, "d" (Lei nº 1.767/2022)'],
  ['RS', 17, '2024-01', 'Norma não identificada na fonte'], ['SC', 17, '2016-01', 'RICMS/SC, art. 26, I'],
  ['SE', 19, '2023-04', 'Lei nº 3.796/1996, art. 18, I, "j" (Lei nº 9.176/2023)', 'Há adicional de 1 ponto em hipóteses específicas, não incluído.'], ['SP', 18, '2021-02', 'RICMS/SP, art. 52, I'],
  ['TO', 20, '2023-04', 'Lei nº 1.287/2001, art. 27, II (Lei nº 4.141/2023)', 'Início da vigência não confirmado.'],
];
for (const [uf, percentual, inicio, norma, texto] of MODAIS) REGRAS_PADRAO.push({ id: 'modal-' + uf, tipo: 'aliquota_interna', tributo: 'ICMS', uf, municipio: '', item: '', percentual, inicio, fim: '', norma, texto: texto || '', fonte: FONTE_ALIQ, conferida: false });
/* Art. 14, VIII, do PR: texto consolidado da SEFA (atualizado até a Lei nº 22.962/2025), lido por extração automatizada. */
Object.assign(REGRAS_PADRAO.find((r) => r.id === 'modal-PR'), {
  fonte: 'https://www.sefanet.pr.gov.br/dados/SEFADOCUMENTOS/7199611580.pdf',
  texto: 'Texto consolidado da SEFA. Pendente conferir o art. 7º da Lei nº 22.926/2025.',
});

/* ---------- mercadorias excluídas da substituição tributária ---------- */
/* A correspondência entre as Seções IV e XXIII do Anexo IX e o segmento 21 do CEST é premissa desta ferramenta, a conferir. */
const EXCLUSOES_ST = [{
  uf: 'PR', cuf: '41', cest: '21', inicio: '2026-03',
  norma: 'Decretos do Paraná nº 12.828/2026 e nº 12.924/2026; RICMS/PR, Anexo IX, Capítulo I, Seções XXIII e IV (revogadas)',
}];
/* cuf: dois primeiros dígitos da chave do documento (UF do emitente); comp: AAAA-MM. */
function exclusaoSt(cuf, cest, comp) {
  const c = String(cest || '').replace(/\D/g, '');
  return c.length !== 7 ? null : EXCLUSOES_ST.find((r) => r.cuf === cuf && c.startsWith(r.cest) && comp >= r.inicio) || null;
}

/* Dias sem expediente bancário nacional: feriados nacionais fixos (Lei nº 662/1949 e Lei nº 14.759/2023, quanto a 20/11)
   e, pelo calendário bancário, Carnaval, Sexta-feira Santa e Corpus Christi. Feriados estaduais e municipais não entram. */
function pascoa(ano) {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(ano, mes - 1, dia);
}
function semExpediente(d) {
  const w = d.getDay();
  if (w === 0 || w === 6) return true;
  const y = d.getFullYear(), md = (d.getMonth() + 1) * 100 + d.getDate();
  if ([101, 421, 501, 907, 1012, 1102, 1115, 1225].includes(md) || (md === 1120 && y >= 2024)) return true;
  const p = pascoa(y), desl = (n) => { const x = new Date(p); x.setDate(x.getDate() + n); return x.getFullYear() * 10000 + (x.getMonth() + 1) * 100 + x.getDate(); };
  return [-48, -47, -2, 60].some((n) => desl(n) === y * 10000 + md);
}
/* Vencimento estimado do DAS da competência 'AAAA-MM': dia 20 do mês seguinte, prorrogado ao primeiro dia útil bancário. */
function vencimentoEstimado(comp) {
  const [y, m] = comp.split('-').map(Number);
  const d = new Date(y, m, 20);
  while (semExpediente(d)) d.setDate(d.getDate() + 1);
  return d;
}

/* Regras guardadas pelo usuário, completadas pelas pré-carregadas. A pré-carregada substitui a cópia guardada
   quando a norma citada mudou, ou quando não foi marcada como conferida e o percentual é o mesmo. */
function mesclarRegras(guardadas, removidas = []) {
  /* "base" registra a norma e o percentual da regra pré-carregada no momento em que foi guardada.
     Diferença entre a regra guardada e a base = edição do usuário, que não se desfaz. */
  const marca = (p) => ({ norma: p.norma, percentual: p.percentual ?? null });
  const atual = (r) => {
    const p = REGRAS_PADRAO.find((x) => x.id === r.id);
    if (!p) return r;
    const b = r.base;
    if (!b || typeof b.norma !== 'string') {
      /* guardada antes de existir a base: mantém o critério anterior e passa a registrar a base */
      return r.norma !== p.norma || (!r.conferida && r.percentual === p.percentual) ? { ...p, base: marca(p) } : { ...r, base: marca(p) };
    }
    const editada = r.norma !== b.norma || (r.percentual ?? null) !== b.percentual;
    const padraoMudou = p.norma !== b.norma || (p.percentual ?? null) !== b.percentual;
    if (!editada) return padraoMudou ? { ...p, base: marca(p) } : r;
    return padraoMudou ? { ...r, padraoMudou: true } : r;
  };
  return [...guardadas.map(atual), ...REGRAS_PADRAO.filter((r) => !removidas.includes(r.id) && !guardadas.some((x) => x.id === r.id)).map((r) => ({ ...r, base: marca(r) }))];
}
const CAPITAIS = [['AC', 'Rio Branco', '1200401'], ['AL', 'Maceió', '2704302'], ['AM', 'Manaus', '1302603'], ['AP', 'Macapá', '1600303'], ['BA', 'Salvador', '2927408'], ['CE', 'Fortaleza', '2304400'], ['DF', 'Brasília', '5300108'], ['ES', 'Vitória', '3205309'], ['GO', 'Goiânia', '5208707'], ['MA', 'São Luís', '2111300'], ['MG', 'Belo Horizonte', '3106200'], ['MS', 'Campo Grande', '5002704'], ['MT', 'Cuiabá', '5103403'], ['PA', 'Belém', '1501402'], ['PB', 'João Pessoa', '2507507'], ['PE', 'Recife', '2611606'], ['PI', 'Teresina', '2211001'], ['PR', 'Curitiba', '4106902'], ['RJ', 'Rio de Janeiro', '3304557'], ['RN', 'Natal', '2408102'], ['RO', 'Porto Velho', '1100205'], ['RR', 'Boa Vista', '1400100'], ['RS', 'Porto Alegre', '4314902'], ['SC', 'Florianópolis', '4205407'], ['SE', 'Aracaju', '2800308'], ['SP', 'São Paulo', '3550308'], ['TO', 'Palmas', '1721000']];
const vigente = (r, comp) => (!r.inicio || comp >= r.inicio) && (!r.fim || comp <= r.fim);
const nomeLocal = (s) => doc(String(s || '').normalize('NFD').replace(/\p{M}/gu, ''));
const casaLocal = (r, uf, mun) => (!r.uf || r.uf === uf) && (!r.municipio || nomeLocal(r.municipio) === nomeLocal(mun));
const casaCodigo = (r, ...cods) => (!r.municipio && !r.codigo) || cods.some((c) => c && (c === r.codigo || c === nomeLocal(r.municipio)));
const casaItem = (r, cod) => !r.item || String(cod || '').startsWith(String(r.item).replace(/\D/g, ''));

/* ---------- consolidação entre origens ---------- */
const DAS = ['IRPJ', 'CSLL', 'COFINS', 'PIS', 'CPP', 'ICMS', 'IPI', 'ISS'];
const tributos = (t) => { const s = String(t || '').toUpperCase(); if (s === 'SIMPLES NACIONAL') return DAS; return s.split(',').map((x) => x.trim()).filter(Boolean); };
/* Linhas de origens diferentes que alcançam o mesmo tributo na mesma competência não se somam:
   prevalece o grupo de menor valor e o outro fica marcado como sobreposto. */
function consolidar(linhas) {
  const grupos = new Map();
  linhas.forEach((l) => { if (l.bucket !== 'ok' && l.bucket !== 'conf') return; const k = l.comp + '|' + l.origem; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(l); });
  const soma = (g) => g.reduce((s, l) => s + l.principal, 0), aceitas = [], sobrepostas = new Set();
  for (const g of [...grupos.values()].sort((a, b) => soma(a) - soma(b))) {
    for (const l of g) {
      const t = tributos(l.tributo), outra = aceitas.find((a) => a.comp === l.comp && a.origem !== l.origem && tributos(a.tributo).some((x) => t.includes(x)));
      if (outra) sobrepostas.add(l); else aceitas.push(l);
    }
  }
  return linhas.map((l) => (sobrepostas.has(l) ? { ...l, bucket: 'sobre', status: 'Sobreposto a outra apuração: não somado', cls: 't-warn' } : l));
}

/* ---------- textos de providência ---------- */
const PGDAS = 'Retificar o PGDAS-D da competência, com a segregação correta, somente após conferir os documentos; em seguida, pedir a restituição ao ente competente pelo meio definido pelo Comitê Gestor ou compensar com débito do mesmo ente e tributo.';
const BASE_REST = 'LC nº 123/2006, art. 21, §§ 5º, 6º, 11, 12 e 14; CTN, arts. 165, I, e 168, I; LC nº 118/2005, art. 3º. Procedimento na Resolução CGSN nº 140/2018 [VERIFICAR FONTE OFICIAL].';
const DEBITO = 'Retificar o PGDAS-D, apurar a diferença e recolher o complemento com acréscimos antes de qualquer pedido de restituição.';

function diagnosticar(e) {
  const hoje = e.hoje || new Date().toISOString().slice(0, 10), regras = e.regras || REGRAS_PADRAO, out = [];
  let fase = 'extrato';
  const add = (f) => {
    f.origem = 'M7-' + fase;
    const lim = f.comp ? limite(f.comp) : '';
    if (f.tipo === 'credito' && lim && lim < hoje) { f.tipo = 'prescrito'; f.achado += ' Prazo de cinco anos aparentemente esgotado, considerada a data estimada do vencimento.'; }
    out.push({ valor: 0, tributo: '', ente: '', cnpj: '', prova: '', ...f, limite: lim });
  };
  const extratos = [...(e.extratos || [])], notas = (e.nfse || []).filter((n) => !n.cancelada && !(e.nfseCanceladas || new Set()).has(n.chave));
  const porPa = new Map(extratos.map((x) => [x.cnpj.slice(0, 8) + compDe(x.pa), x]));
  const issAnterior = (cnpj, comp) => {
    const x = porPa.get(cnpj + anterior(comp)); if (!x) return null;
    const rbt = x.rbt12p ?? x.rbt12; if (rbt == null) return null;
    const as = [...new Set(x.ativ.map((a) => classificar(a.desc).anexo).filter(Boolean))];
    if (as.length !== 1) return null;
    return calcular(as[0], rbt, 0)?.iss || null;
  };

  for (const x of extratos) {
    fase = 'extrato';
    const comp = compDe(x.pa), cnpj = x.cnpj.slice(0, 8), rbt = x.rbt12p ?? x.rbt12, base = { comp, cnpj };
    const rec = e.recibos?.get?.(x.apuracao);
    if (rec && (rec.receita !== x.rpa || rec.debito !== x.total?.[8])) add({ ...base, tipo: 'sanear', titulo: 'Recibo diverge do extrato', achado: 'Receita ou débito do recibo não conferem com o extrato.', correcao: 'Obter o extrato e o recibo da última apuração transmitida.', como: 'Emitir novamente no Portal do Simples Nacional e reimportar o par de documentos.', base: 'LC nº 123/2006, art. 18, § 15-A [VERIFICAR FONTE OFICIAL].', prova: 'Extrato e recibo' });
    const soma = x.ativ.reduce((t, a) => t + a.receita, 0);
    if (soma !== x.rpa) add({ ...base, tipo: 'sanear', titulo: 'Leitura incompleta do extrato', achado: `As atividades lidas somam ${brl(soma)} e a receita do período é ${brl(x.rpa)}.`, correcao: 'Conferir manualmente todas as atividades antes de usar o resultado.', como: 'Comparar o PDF com a tela do Módulo 2.', base: 'LC nº 123/2006, art. 18, § 4º.', prova: 'Extrato' });
    if (comp >= '2027-01') add({ ...base, tipo: 'conferir', titulo: 'Competência alcançada pela reforma tributária', achado: 'As tabelas desta ferramenta não incorporam as alterações da LC nº 214/2025 com efeitos a partir de 2027.', correcao: 'Não utilizar o recálculo desta competência.', como: 'Apurar manualmente com a legislação vigente.', base: 'LC nº 214/2025 [VERIFICAR FONTE OFICIAL].' });
    if (x.semPagamento) add({ ...base, tipo: 'sanear', titulo: 'Pagamento não reconhecido', achado: 'O extrato não reconhece o pagamento do DAS.', correcao: 'Comprovar o pagamento; sem ele não há indébito a restituir.', como: 'Obter o comprovante de arrecadação; se não pago, retificar a declaração, se for o caso, e regularizar o débito.', base: 'CTN, art. 165, I.', prova: 'Comprovante de arrecadação' });
    if (x.impedido) add({ ...base, tipo: 'conferir', titulo: 'Sublimite: ICMS e ISS fora do DAS', achado: 'O estabelecimento está impedido de recolher ICMS e ISS pelo Simples Nacional.', correcao: 'Conferir as guias estaduais e municipais próprias.', como: 'Comparar a apuração normal de ICMS e ISS com os documentos fiscais.', base: 'LC nº 123/2006, arts. 19 e 20.', prova: 'Guias estaduais e municipais' });

    x.ativ.forEach((a, i) => {
      const c = classificar(a.desc), rotulo = `Atividade ${i + 1}`, t = a.trib?.slice(0, 8); // a 9ª coluna é o total
      if (!t) { add({ ...base, tipo: 'sanear', titulo: `${rotulo}: tributos não lidos`, achado: 'Não foi possível ler os valores por tributo.', correcao: 'Conferir manualmente.', como: 'Comparar com o PDF.', base: 'LC nº 123/2006, art. 18.' }); return; }
      const ja = new Set(); // tributos já apontados: não voltam a ser somados em outro apontamento
      const indevido = (nomes, titulo, achado, correcao, fundamento, ente, prova) => {
        nomes = nomes.filter((n) => !ja.has(n));
        const v = nomes.reduce((s, n) => s + t[TRIB.indexOf(n)], 0);
        if (v > TOL) nomes.forEach((n) => ja.add(n));
        if (v > TOL) add({ ...base, tipo: x.semPagamento ? 'conferir' : 'credito', titulo: `${rotulo}: ${titulo}`, tributo: nomes.filter((n) => t[TRIB.indexOf(n)]).join(', '), ente, valor: v, achado, correcao, como: PGDAS, base: `${fundamento}; ${BASE_REST}`, prova });
      };
      if (c.retido) indevido(['ISS'], 'ISS cobrado no DAS sobre receita com retenção', 'A atividade foi declarada com retenção, mas há ISS no débito.', 'Excluir o ISS desta receita no DAS.', 'LC nº 123/2006, art. 18, § 4º-A, II, e art. 21, § 4º', 'Município', 'NFS-e com retenção e comprovante do tomador');
      if (c.exporta) indevido(['Cofins', 'PIS', 'ISS', 'IPI', 'ICMS'], 'tributos imunes ou não incidentes sobre exportação', 'Há tributos desonerados sobre receita declarada como exportação.', 'Segregar a receita de exportação.', 'CF, art. 149, § 2º, I; LC nº 123/2006, art. 18, §§ 4º-A, IV, e 14; LC nº 116/2003, art. 2º, I e parágrafo único; STF, Tema 207', 'União e Município', 'Contrato, fatura, ingresso de divisas e prova de que o resultado ocorreu no exterior');
      if (c.anexo === 'IV') indevido(['CPP'], 'CPP no DAS em atividade do Anexo IV', 'O Anexo IV não inclui a contribuição patronal no DAS.', 'Reenquadrar a receita e conferir o recolhimento previdenciário em separado.', 'LC nº 123/2006, art. 18, § 5º-C', 'União', 'Extrato, DCTFWeb e guias');

      if (c.grupo === 'locacao') indevido(['ISS'], 'ISS no DAS em locação de bens móveis', 'A locação de bens móveis é tributada sem a parcela do ISS.', 'Excluir o ISS desta receita no DAS, confirmado que não há serviço embutido no contrato.', 'LC nº 123/2006, art. 18, § 4º, V', 'Município', 'Contrato de locação e documentos de cobrança');

      // Regras estaduais e municipais cadastradas.
      for (const r of regras.filter((r) => ['isencao', 'reducao', 'observacao'].includes(r.tipo) && vigente(r, comp) && casaLocal(r, x.uf, x.municipio))) {
        const anexoAtiv = c.grupo === 'revenda' ? 'I' : c.grupo === 'industria' ? 'II' : c.anexo;
        if (r.anexos?.length && !r.anexos.includes(anexoAtiv)) continue;
        if (r.tipo === 'observacao' && r.tributo === 'ISS' && !['servico', 'locacao', 'ipi-iss'].includes(c.grupo)) continue;
        if (rbt == null || rbt < (r.rbtMin || 0) || (r.rbtMax && rbt > r.rbtMax)) continue;
        if (r.tipo === 'observacao') { add({ ...base, tipo: 'conferir', titulo: `${rotulo}: tratamento local a examinar`, tributo: r.tributo, achado: r.texto || 'Há regra local cadastrada para esta situação.', correcao: 'Verificar se a empresa preenche os requisitos.', como: 'Ler a norma, reunir a prova dos requisitos e, se cabível, segregar no PGDAS-D.', base: `${r.norma}; LC nº 123/2006, art. 18, §§ 20 e 20-A.` }); continue; }
        const k = TRIB.indexOf(r.tributo); if (k < 0 || t[k] <= TOL) continue;
        let esperado = null;
        if (+r.percentual >= 100) esperado = 0;
        else if (r.tributo === 'ISS' && c.anexo) { const cheio = calcular(c.anexo, rbt, a.receita); if (cheio) esperado = Math.round(cheio.trib[7] * (1 - r.percentual / 100)); }
        else if (r.tributo === 'ICMS' && c.grupo === 'revenda' && faixaDe(rbt) < 5) { const f = faixaDe(rbt); esperado = Math.round(a.receita * efetiva(AL1, f, rbt) * ICMS1[f] / 100 * (1 - r.percentual / 100)); }
        const origem = r.conferida ? '' : ' Regra ainda não marcada como conferida em fonte oficial.';
        if (esperado === null) add({ ...base, tipo: 'conferir', titulo: `${rotulo}: ${r.tipo} local não calculada`, tributo: r.tributo, achado: `A regra alcança a atividade, mas o valor devido não pôde ser calculado.${origem}`, correcao: 'Calcular manualmente.', como: 'Aplicar a norma à alíquota efetiva da competência.', base: `${r.norma} [VERIFICAR FONTE OFICIAL]` });
        else if (!ja.has(r.tributo) && t[k] - esperado > TOL && ja.add(r.tributo)) add({ ...base, tipo: r.conferida && !x.semPagamento ? 'credito' : 'conferir', titulo: `${rotulo}: ${r.tributo} acima do previsto na ${r.tipo === 'isencao' ? 'isenção' : 'redução'} local`, tributo: r.tributo, ente: r.tributo === 'ICMS' ? 'Estado' : 'Município', valor: t[k] - esperado, achado: `Declarado ${brl(t[k])}; esperado ${brl(esperado)}.${origem}`, correcao: 'Informar a isenção ou redução na segregação, se atendidos os requisitos.', como: PGDAS, base: `${r.norma}; LC nº 123/2006, art. 18, §§ 20 e 20-A; ${BASE_REST}`, prova: 'Texto vigente da norma local e prova dos requisitos' });
      }

      if (!['servico', 'locacao', 'transporte', 'ipi-iss'].includes(c.grupo)) return;
      if (rbt == null) { add({ ...base, tipo: 'sanear', titulo: `${rotulo}: RBT12 ausente`, achado: 'Sem RBT12 não há recálculo.', correcao: 'Conferir o extrato.', como: 'Reimportar ou informar manualmente.', base: 'LC nº 123/2006, art. 18, § 1º.' }); return; }

      const excluir = [];
      if (c.retido || c.fixo || x.impedido || c.grupo === 'locacao') excluir.push('ISS');
      if (c.exporta) excluir.push('Cofins', 'PIS', 'ISS', 'IPI', 'ICMS');
      if (x.impedido || (c.grupo === 'transporte' && c.comSt)) excluir.push('ICMS');
      const dec = t.reduce((s, v) => s + v, 0);
      const k = cnpj + comp, folha = e.folha?.[k] ?? folhaDoExtrato(x.folha, comp);

      /* Anexo não escrito na descrição: escolha do usuário ou o único que reproduz os valores declarados. */
      let anexo = c.anexo, inferido = false;
      if (!anexo) {
        const manual = e.anexoManual?.[`${k}|${i}`];
        const compativeis = ['III', 'IV', 'V'].filter((n) => { const y = calcular(n, rbt, a.receita, excluir); return y && Math.abs(y.total - dec) <= TOL * 2; });
        anexo = manual || (compativeis.length === 1 ? compativeis[0] : null);
        inferido = !!anexo;
        if (inferido) add({ ...base, tipo: 'sanear', titulo: `${rotulo}: Anexo ${anexo} ${manual ? 'informado manualmente' : 'deduzido dos valores declarados'}`, achado: `A descrição não indica o anexo: ${a.desc.slice(0, 160)}`, correcao: 'Confirmar o anexo no PGDAS-D antes de usar o resultado.', como: 'Confrontar o CNAE, o contrato e as notas com os §§ do art. 18.', base: 'LC nº 123/2006, art. 18, §§ 5º-B a 5º-F, 5º-I e 5º-J.', prova: 'Extrato e contratos' });
        else { add({ ...base, tipo: 'conferir', titulo: `${rotulo}: anexo não identificado`, achado: `Descrição não classificada: ${a.desc.slice(0, 160)}`, correcao: 'Escolher o anexo no Módulo 7 para recalcular.', como: 'Confrontar o CNAE, o contrato e as notas com os §§ do art. 18.', base: 'LC nº 123/2006, art. 18, §§ 5º-B a 5º-F e 5º-I.', semAnexo: `${k}|${i}` }); return; }
      }
      const firme = (dif) => !x.semPagamento && !inferido && dif > 0;

      /* Fator r: quando indica outro anexo, absorve a divergência de cálculo para não somar duas vezes. */
      const sujeito = c.sujeito === true || anexo === 'V' || e.sujeitoFatorR?.[cnpj] === true;
      let porFator = false;
      if (sujeito && !c.exporta && (anexo === 'III' || anexo === 'V') && c.grupo === 'servico') {
        if (folha == null || !x.rbt12) add({ ...base, tipo: 'conferir', titulo: `${rotulo}: fator r sem folha informada`, achado: 'A atividade depende do fator r e não há folha dos 12 meses anteriores.', correcao: 'Informar a folha, com encargos, no quadro do fator r.', como: 'Somar remunerações, pró-labore, contribuição patronal previdenciária e FGTS efetivamente recolhidos nos 12 meses anteriores.', base: 'LC nº 123/2006, art. 18, §§ 5º-J, 5º-K, 5º-M e 24.', prova: 'eSocial, DCTFWeb, GFD e folhas' });
        else {
          const r = folha / x.rbt12, devidoAnexo = r >= 0.28 ? 'III' : 'V';
          const inicio = x.rbt12p != null && x.rbt12p !== x.rbt12;
          const nota = inicio ? ' Empresa em início de atividade: conferir a regra própria de cálculo da razão [VERIFICAR FONTE OFICIAL].' : '';
          const certo = calcular(devidoAnexo, rbt, a.receita, excluir);
          if (anexo !== devidoAnexo && certo) {
            porFator = true;
            const dif = TRIB.reduce((s, n, j) => s + (ja.has(n) ? 0 : t[j] - certo.trib[j]), 0);
            add({ ...base, tipo: inicio ? 'conferir' : dif > 0 ? (firme(dif) ? 'credito' : 'conferir') : 'debito', titulo: `${rotulo}: fator r indica o Anexo ${devidoAnexo}`, tributo: 'Simples Nacional', valor: Math.abs(dif), achado: `Fator r de ${pct(r)} (folha ${brl(folha)} ÷ RBT12 ${brl(x.rbt12)}), declarado no Anexo ${anexo}.${nota}`, correcao: `Tributar a receita pelo Anexo ${devidoAnexo}.`, como: dif > 0 ? PGDAS : DEBITO, base: `LC nº 123/2006, art. 18, §§ 5º-J, 5º-K, 5º-M e 24; ${dif > 0 ? BASE_REST : 'art. 35.'}`, prova: 'Folha de 12 meses com encargos efetivamente recolhidos' });
          }
        }
      }

      const esp = calcular(anexo, rbt, a.receita, excluir);
      if (!esp || esp.faixa === 6) add({ ...base, tipo: 'conferir', titulo: `${rotulo}: receita acima do sublimite`, achado: 'Na sexta faixa o ISS e o ICMS são apurados fora do DAS; o recálculo automático não foi aplicado.', correcao: 'Conferir manualmente.', como: 'Aplicar o Anexo correspondente e a legislação local.', base: 'LC nº 123/2006, arts. 19 e 20 e Anexos II a V.' });
      else if (!c.beneficio && !porFator) {
        const idx = TRIB.map((_, j) => j).filter((j) => !ja.has(TRIB[j]));
        const dif = idx.reduce((s, j) => s + t[j] - esp.trib[j], 0);
        if (Math.abs(dif) > TOL * 2) {
          const quais = idx.filter((j) => Math.abs(t[j] - esp.trib[j]) > TOL).map((j) => `${TRIB[j]}: declarado ${brl(t[j])}, recalculado ${brl(esp.trib[j])}`).join('; ');
          const regra = { 'III-T': 'art. 18, § 5º-E, e Anexos I e III', 'II-ISS': 'art. 18, § 4º, VI, e Anexos II e III' }[anexo] || `art. 18, §§ 1º-A e 4º, e Anexo ${anexo}`;
          const nome = { 'III-T': 'III sem ISS e com ICMS do I', 'II-ISS': 'II sem ICMS e com ISS do III' }[anexo] || anexo;
          add({ ...base, tipo: dif > 0 ? (firme(dif) ? 'credito' : 'conferir') : 'debito', titulo: `${rotulo}: valor do DAS diverge do recálculo`, tributo: 'Simples Nacional', valor: Math.abs(dif), achado: `Anexo ${nome}, ${esp.faixa}ª faixa, alíquota efetiva ${pct(esp.ae)}. ${quais}.`, correcao: 'Identificar a causa (RBT12, anexo, segregação, benefício) e ajustar.', como: dif > 0 ? PGDAS : DEBITO, base: `LC nº 123/2006, ${regra}; ${dif > 0 ? BASE_REST : 'art. 35.'}`, prova: 'Extrato e comprovante de arrecadação' });
        }
      }
      if (!sujeito && anexo === 'III' && c.sujeito === false && /^Nenhuma/i.test(x.folha || '')) {
        const v = calcular('V', rbt, a.receita, excluir);
        add({ ...base, tipo: 'conferir', titulo: `${rotulo}: enquadramento no Anexo III sem fator r e sem folha`, valor: v ? Math.max(0, v.total - t.reduce((s, n) => s + n, 0)) : 0, tributo: 'Simples Nacional', achado: 'Se o serviço for dos que dependem do fator r, a tributação sem folha é pelo Anexo V; o valor indicado é a diferença hipotética a recolher.', correcao: 'Confirmar a atividade efetivamente prestada.', como: 'Confrontar CNAE, contrato social, notas e contratos com o art. 18, § 5º-B; se for o caso, marcar a empresa como sujeita ao fator r.', base: 'LC nº 123/2006, art. 18, §§ 5º-B, 5º-J e 5º-M.', prova: 'Contratos e notas' });
      }
      if (anexo === 'IV') add({ ...base, tipo: 'conferir', titulo: `${rotulo}: contribuição patronal fora do DAS`, achado: 'Atividade do Anexo IV: a contribuição patronal é recolhida separadamente e pode haver retenção na nota.', correcao: 'Conferir DCTFWeb, retenções sofridas e eventual saldo a restituir ou compensar.', como: 'Confrontar retenções destacadas com as declarações previdenciárias.', base: 'LC nº 123/2006, art. 18, § 5º-C; Lei nº 8.212/1991, art. 31.', prova: 'DCTFWeb, EFD-Reinf e notas' });
    });

    /* Confronto com as NFS-e */
    fase = 'notas';
    const servicos = x.ativ.filter((a) => classificar(a.desc).grupo === 'servico');
    const doMes = notas.filter((n) => n.prest.slice(0, 8) === cnpj && n.comp === comp);
    if (!servicos.length) continue;
    if (!doMes.length) { add({ ...base, tipo: 'sanear', titulo: 'NFS-e da competência não importadas', achado: 'Sem as notas não se confere receita, retenção, local do imposto nem exportação.', correcao: 'Importar as NFS-e emitidas, inclusive eventos de cancelamento.', como: 'Baixar os XML no emissor nacional ou no portal do Município.', base: 'LC nº 123/2006, art. 26, I [VERIFICAR FONTE OFICIAL].' }); continue; }
    const total = (l) => l.reduce((s, n) => s + n.valor, 0);
    const declServ = servicos.reduce((s, a) => s + a.receita, 0), emitido = total(doMes);
    if (Math.abs(emitido - declServ) > TOL) add({ ...base, tipo: emitido > declServ ? 'debito' : 'sanear', titulo: 'Receita das NFS-e diverge da declarada', tributo: 'Base de cálculo', valor: Math.abs(emitido - declServ), achado: `NFS-e: ${brl(emitido)}; PGDAS-D (serviços): ${brl(declServ)}. O valor indicado é diferença de base, não de tributo.`, correcao: 'Conciliar notas, cancelamentos, deduções e regime de reconhecimento da receita.', como: emitido > declServ ? DEBITO : 'Localizar notas faltantes ou justificar a receita declarada a maior; só então retificar.', base: 'LC nº 123/2006, art. 3º, § 1º, e art. 18, § 3º.', prova: 'XML das notas e eventos' });
    const declRet = servicos.filter((a) => classificar(a.desc).retido).reduce((s, a) => s + a.receita, 0), notasRet = total(doMes.filter((n) => n.retido));
    if (notasRet - declRet > TOL) {
      const alvo = servicos.find((a) => !classificar(a.desc).retido && !classificar(a.desc).exporta && a.trib?.[7] > 0);
      const v = alvo ? Math.round(alvo.trib[7] * Math.min(1, (notasRet - declRet) / alvo.receita)) : 0;
      add({ ...base, tipo: v && !x.semPagamento ? 'credito' : 'conferir', titulo: 'ISS retido nas notas e não segregado', tributo: 'ISS', ente: 'Município', valor: v, achado: `Notas com retenção: ${brl(notasRet)}; declarado com retenção: ${brl(declRet)}.`, correcao: 'Segregar a receita com ISS retido.', como: PGDAS, base: `LC nº 123/2006, art. 18, § 4º-A, II, e art. 21, § 4º; ${BASE_REST}`, prova: 'NFS-e, comprovante de retenção e de recolhimento pelo tomador' });
    } else if (declRet - notasRet > TOL) add({ ...base, tipo: 'debito', titulo: 'Retenção declarada sem nota correspondente', tributo: 'ISS', ente: 'Município', valor: declRet - notasRet, achado: `Declarado com retenção: ${brl(declRet)}; notas com retenção: ${brl(notasRet)}. Valor de base, não de tributo.`, correcao: 'Comprovar a retenção ou tributar o ISS no DAS.', como: DEBITO, base: 'LC nº 123/2006, art. 21, § 4º.', prova: 'Comprovantes do tomador' });
    const declExp = servicos.filter((a) => classificar(a.desc).exporta).reduce((s, a) => s + a.receita, 0), notasExp = total(doMes.filter((n) => n.situacaoIss === 'exportacao'));
    if (notasExp - declExp > TOL) {
      const alvo = servicos.find((a) => !classificar(a.desc).exporta && a.trib);
      const v = alvo ? Math.round([2, 3, 7].reduce((s, k) => s + alvo.trib[k], 0) * Math.min(1, (notasExp - declExp) / alvo.receita)) : 0;
      add({ ...base, tipo: 'conferir', titulo: 'Exportação de serviço não segregada', tributo: 'PIS, Cofins, ISS', ente: 'União e Município', valor: v, achado: `Notas de exportação: ${brl(notasExp)}; declarado como exportação: ${brl(declExp)}.`, correcao: 'Comprovar a exportação e segregar a receita.', como: PGDAS, base: `CF, art. 149, § 2º, I; LC nº 123/2006, art. 18, § 14; LC nº 116/2003, art. 2º, I e parágrafo único; STF, Tema 207; ${BASE_REST}`, prova: 'Contrato, ingresso de divisas e prova do resultado no exterior' });
    }
  }

  /* Exame nota a nota */
  fase = 'notas';
  for (const n of notas) {
    const cnpj = n.prest.slice(0, 8), x = porPa.get(cnpj + n.comp);
    if (e.cnpj && cnpj !== e.cnpj.slice(0, 8)) continue;
    const base = { comp: n.comp, cnpj, prova: `NFS-e ${n.numero}` }, item = `NFS-e ${n.numero}`, cod = n.codigo || '';
    const sub = cod.slice(0, 4);
    if (n.aliquota > 5) add({ ...base, tipo: 'conferir', titulo: `${item}: alíquota de ISS acima de 5%`, tributo: 'ISS', ente: 'Município', valor: Math.round(n.valor * (n.aliquota - 5) / 100), achado: `Alíquota de ${n.aliquota}%.`, correcao: 'Exigir a correção do documento e, se recolhido, a devolução do excesso.', como: 'Requerer ao Município, com prova do recolhimento e do encargo.', base: 'LC nº 116/2003, art. 8º, II; CTN, arts. 165 e 166.' });
    if (n.aliquota > 0 && n.aliquota < 2 && !['0702', '0705', '1601'].includes(sub)) add({ ...base, tipo: 'conferir', titulo: `${item}: alíquota de ISS abaixo de 2%`, tributo: 'ISS', ente: 'Município', achado: `Alíquota de ${n.aliquota}%.`, correcao: 'Conferir a lei municipal e a alíquota efetiva informada.', como: 'Se a lei municipal violar o mínimo e o tomador for de outro Município, avaliar a restituição.', base: 'LC nº 116/2003, art. 8º-A, §§ 1º a 3º.' });
    if (n.retido) {
      const esperado = issAnterior(cnpj, n.comp), fixo = x?.ativ.some((a) => classificar(a.desc).fixo);
      if (fixo) add({ ...base, tipo: 'conferir', titulo: `${item}: retenção com ISS em valor fixo`, tributo: 'ISS', ente: 'Município', achado: 'Há retenção embora a empresa declare ISS em valor fixo.', correcao: 'Cessar a retenção e pedir a devolução.', como: 'Notificar o tomador e requerer ao Município.', base: 'LC nº 123/2006, art. 21, § 4º, IV.' });
      if (n.aliquota == null) add({ ...base, tipo: 'conferir', titulo: `${item}: retenção sem alíquota informada`, tributo: 'ISS', ente: 'Município', achado: 'Sem a alíquota no documento, aplica-se 5%.', correcao: 'Informar a alíquota efetiva nas próximas notas.', como: 'Parametrizar o emissor com a alíquota efetiva do mês anterior.', base: 'LC nº 123/2006, art. 21, § 4º, I e V.' });
      else if (esperado) {
        const dif = n.aliquota / 100 - esperado;
        if (Math.abs(dif) > 0.0001) add({ ...base, tipo: dif > 0 ? 'conferir' : 'debito', titulo: `${item}: alíquota retida ${dif > 0 ? 'maior' : 'menor'} que a efetiva`, tributo: 'ISS', ente: 'Município', valor: Math.round(n.valor * Math.abs(dif)), achado: `Retido a ${n.aliquota}%; alíquota efetiva de ISS do mês anterior: ${pct(esperado)}.`, correcao: dif > 0 ? 'Corrigir a parametrização e avaliar pedido de devolução do excesso.' : 'Recolher a diferença em guia do Município e corrigir a parametrização.', como: dif > 0 ? 'O valor retido é definitivo para fins do Simples; requerer ao Município, observada a legislação local e o art. 166 do CTN.' : 'Emitir guia municipal complementar.', base: 'LC nº 123/2006, art. 21, § 4º, I, VI e VII; CTN, arts. 165 e 166.' });
      } else add({ ...base, tipo: 'sanear', titulo: `${item}: alíquota retida sem parâmetro`, tributo: 'ISS', achado: 'Importe o extrato do mês anterior para conferir a alíquota retida.', correcao: 'Completar os documentos.', como: 'Importar o PGDAS-D do mês anterior.', base: 'LC nº 123/2006, art. 21, § 4º, I.' });
    }
    if (n.incid && n.munPrest && cod) {
      const fora = foraDoEstabelecimento(cod), tomador = NO_TOMADOR.includes(sub);
      if (!fora && !tomador && n.incid !== n.munPrest) add({ ...base, tipo: 'conferir', titulo: `${item}: ISS indicado fora do Município do prestador`, tributo: 'ISS', ente: 'Município', achado: `Subitem ${sub}: incidência no Município ${n.incid}, prestador em ${n.munPrest}. A regra geral é o local do estabelecimento.`, correcao: 'Confirmar o estabelecimento prestador e o Município competente.', como: 'Se houve recolhimento ao ente errado, requerer a restituição e regularizar no competente.', base: 'LC nº 116/2003, art. 3º, caput, e art. 4º.' });
      if (fora && n.localPrest && n.incid !== n.localPrest) add({ ...base, tipo: 'conferir', titulo: `${item}: local de incidência diverge do local da prestação`, tributo: 'ISS', ente: 'Município', achado: `Subitem ${sub} tem regra especial de local; prestação em ${n.localPrest}, incidência em ${n.incid}.`, correcao: 'Confirmar o local pela exceção aplicável.', como: 'Conferir contrato e medições; ajustar nota e segregação.', base: 'LC nº 116/2003, art. 3º, incisos.' });
    }
    if (['0702', '0705'].includes(sub) && !n.deducao) add({ ...base, tipo: 'conferir', titulo: `${item}: obra sem dedução de materiais`, tributo: 'ISS', ente: 'Município', achado: 'Serviço dos subitens 7.02 ou 7.05 sem dedução de materiais.', correcao: 'Verificar se há material dedutível comprovado.', como: 'Reunir notas dos materiais e conferir o alcance admitido pelo Município e pela jurisprudência [VERIFICAR FONTE OFICIAL].', base: 'LC nº 116/2003, art. 7º, § 2º, I; LC nº 123/2006, art. 18, § 23.' });
    if (n.situacaoIss === 'imune' || n.situacaoIss === 'isento') add({ ...base, tipo: 'conferir', titulo: `${item}: ${n.situacaoIss === 'imune' ? 'imunidade' : 'isenção'} indicada na nota`, tributo: 'ISS', ente: 'Município', achado: 'Conferir se o benefício foi refletido no PGDAS-D e se há amparo.', correcao: 'Comprovar o fundamento e segregar a receita.', como: 'Identificar a norma, os requisitos e eventual ato de reconhecimento.', base: n.situacaoIss === 'imune' ? 'CF, art. 150, VI; forma de segregação no Simples Nacional [VERIFICAR FONTE OFICIAL].' : 'LC nº 123/2006, art. 18, §§ 4º-A, III, 20 e 20-A; lei municipal.' });
    if (n.retCP > 0) {
      const iv = x?.ativ.some((a) => classificar(a.desc).anexo === 'IV');
      const semIv = x && !iv;
      add({ ...base, tipo: semIv ? 'credito' : 'conferir', titulo: `${item}: retenção previdenciária sofrida`, tributo: 'Contribuição previdenciária', ente: 'União', valor: n.retCP, achado: semIv ? 'Retenção sobre empresa sem receita do Anexo IV na competência.' : 'Retenção a compensar ou restituir conforme o enquadramento.', correcao: semIv ? 'Pedir a restituição e orientar o tomador a não reter.' : 'Vincular a retenção à declaração previdenciária.', como: 'Pedido eletrônico de restituição da retenção pelo PER/DCOMP, com nota e prova do recolhimento [VERIFICAR FONTE OFICIAL: IN RFB nº 2.055/2021].', base: 'STJ, Súmula 425; LC nº 123/2006, art. 18, § 5º-C; Lei nº 8.212/1991, art. 31; CTN, art. 168, I.' });
    }
    if (n.retIR + n.retCSLL > 0) add({ ...base, tipo: 'conferir', titulo: `${item}: retenção de IR ou contribuições na fonte`, tributo: 'IRRF, CSLL', ente: 'União', valor: n.retIR + n.retCSLL, achado: 'A nota indica retenção federal em empresa do Simples Nacional.', correcao: 'Confirmar a dispensa aplicável e pedir a devolução, se indevida.', como: 'Entregar ao tomador a declaração de optante e avaliar o PER/DCOMP.', base: 'IN RFB nº 765/2007 e IN SRF nº 459/2004, art. 3º [VERIFICAR FONTE OFICIAL].' });
    for (const r of regras.filter((r) => r.tipo === 'observacao' && r.tributo === 'ISS' && (r.item || r.municipio || r.codigo) && casaItem(r, cod) && vigente(r, n.comp) && casaCodigo(r, n.incid, n.munPrest))) add({ ...base, tipo: 'conferir', titulo: `${item}: regra municipal cadastrada`, tributo: 'ISS', ente: 'Município', achado: `${r.texto || 'Há regra municipal cadastrada.'}${r.percentual != null ? ` Alíquota anotada: ${r.percentual}%.` : ''}`, correcao: 'Examinar os requisitos.', como: 'Aplicar a norma e ajustar nota e segregação.', base: r.norma });
  }

  fase = 'difal';
  /* ICMS: diferencial de alíquotas e imunidades, por NF-e */
  const empresa = (e.cnpj || '').slice(0, 8), grupos = new Map(), fora = new Map(), devolucoes = new Map();
  for (const d of e.nfe || []) {
    if (!empresa || d.tpNF !== '1' || d.amb === '2' || (d.status && !['100', '150'].includes(d.status)) || e.nfeCanceladas?.get?.(d.chave)) continue;
    const entrada = d.dest.slice(0, 8) === empresa && d.emit.slice(0, 8) !== empresa, saida = d.emit.slice(0, 8) === empresa;
    if (saida) {
      const v = d.itens.reduce((s, i) => s + i.ufDestIcms, 0);
      if (v && d.ufEmit !== d.ufDest && d.indIE === '9' && ['1', '4', ''].includes(d.crt)) add({ comp: d.comp, cnpj: empresa, tipo: 'conferir', titulo: 'DIFAL ao destino em venda a não contribuinte', tributo: 'ICMS DIFAL', ente: d.ufDest, valor: v, achado: `Nota de optante com ICMS destacado à UF de destino (${d.ufEmit} para ${d.ufDest}).`, correcao: 'Confirmar o recolhimento; se feito por optante do Simples, avaliar a restituição e corrigir o emissor.', como: 'Reunir a GNRE, comprovar o encargo (CTN, art. 166) e requerer à UF de destino.', base: 'STF, ADI 5464 e ADI 5469 (cláusula nona do Convênio ICMS nº 93/2015) [VERIFICAR FONTE OFICIAL quanto à modulação e à legislação posterior da UF].', prova: `NF-e ${d.chave} e GNRE` });
      const livros = d.itens.filter((i) => /^490[1-4]/.test(i.ncm) && /^[56]1/.test(i.cfop)).reduce((s, i) => s + i.valor, 0);
      if (livros) add({ comp: d.comp, cnpj: empresa, tipo: 'conferir', titulo: 'Venda de livro, jornal ou periódico', tributo: 'ICMS', ente: 'Estado', achado: `Receita de ${brl(livros)} em posições 4901 a 4904: conferir se há imunidade e se foi segregada.`, correcao: 'Confirmar o enquadramento do produto e segregar a receita imune.', como: PGDAS, base: 'CF, art. 150, VI, "d"; aplicação no Simples Nacional [VERIFICAR FONTE OFICIAL].', prova: `NF-e ${d.chave}` });
    }
    /* Devolução interestadual emitida pela própria empresa: não é abatida automaticamente. */
    if (saida && d.fin === '4' && d.ufEmit !== d.ufDest) {
      const k = `${d.comp}|${d.ufEmit}`; devolucoes.set(k, (devolucoes.get(k) || 0) + d.itens.reduce((s, i) => s + i.valor, 0));
    }
    if (entrada && d.fin !== '4' && d.ufEmit && d.ufDest && d.ufEmit !== d.ufDest) for (const i of d.itens) {
      if (!i.valor) continue;
      if (/^640[134]/.test(i.cfop) || ['10', '30', '60', '70'].includes(i.cst) || ['201', '202', '203', '500'].includes(i.csosn)) continue;
      if (!aquisicao(i.cfop)) { const k = `${d.comp}|${d.ufDest}`, f = fora.get(k) || { v: 0, cfops: new Set(), chaves: new Set() }; f.v += i.valor; f.cfops.add(i.cfop); f.chaves.add(d.chave); fora.set(k, f); continue; }
      const k = `${d.comp}|${d.ufDest}`, g = grupos.get(k) || { devido: 0, base: 0, ipi: 0, naoConferida: false, semAliquota: new Set(), chaves: new Set(), presumida: false };
      const inter = aliquotaInterestadual(i, d.ufEmit, d.ufDest);
      const aplicaveis = regras.filter((r) => r.uf === d.ufDest && vigente(r, d.comp) && casaItem(r, i.ncm)).sort((a, b) => String(b.item || '').length - String(a.item || '').length || !!b.conferida - !!a.conferida || /^modal-/.test(a.id) - /^modal-/.test(b.id));
      const interna = aplicaveis.find((r) => r.tipo === 'aliquota_interna');
      g.base += i.valor; g.ipi += i.ipi || 0; g.chaves.add(d.chave); if (aplicaveis.some((r) => ['aliquota_interna', 'isencao_difal'].includes(r.tipo) && (r.tipo === 'isencao_difal' || r === interna) && !r.conferida)) g.naoConferida = true; if (inter.origem !== 'destacada na nota') g.presumida = true;
      if (!aplicaveis.some((r) => r.tipo === 'isencao_difal')) {
        if (!interna) g.semAliquota.add(i.ncm);
        else {
          const a = interna.percentual / 100, b = inter.p / 100;
          const v = interna.baseDupla ? (i.valor * (1 - b) / (1 - a)) * a - i.valor * b : i.valor * (a - b);
          g.devido += Math.max(0, Math.round(v));
        }
      }
      grupos.set(k, g);
    }
  }
  for (const [k, f] of fora) {
    const [comp, uf] = k.split('|');
    add({ comp, cnpj: empresa, tipo: 'conferir', titulo: `DIFAL ${uf}: entradas com CFOP fora do cálculo`, tributo: 'ICMS DIFAL', ente: uf, achado: `Itens com CFOP ${[...f.cfops].sort().join(', ')}, no total de ${brl(f.v)}, não entraram no cálculo (transferência, remessa, bonificação, combustível, serviço ou outra operação).`, correcao: 'Examinar a natureza de cada operação e calcular à parte o que for aquisição sujeita ao diferencial.', como: 'Confrontar a nota com o contrato e a escrituração.', base: 'LC nº 123/2006, art. 13, § 1º, XIII, "g" e "h".', prova: `${f.chaves.size} NF-e` });
  }
  for (const [k, g] of grupos) {
    const [comp, uf] = k.split('|'), pago = e.difalPago?.[k], lei = regras.find((r) => r.tipo === 'lei_difal' && r.uf === uf && vigente(r, comp));
    const base = { comp, cnpj: empresa, tributo: 'ICMS DIFAL', ente: uf, prova: `${g.chaves.size} NF-e de entrada, guias de recolhimento` };
    const fund = `LC nº 123/2006, art. 13, § 1º, XIII, "g" e "h", e § 5º; STF, Temas 517 e 1284${lei ? '; ' + lei.norma : ''}`;
    const devolvido = devolucoes.get(k) || 0;
    const duvidas = [g.presumida && 'parte das alíquotas interestaduais foi presumida (Resoluções do Senado nº 22/1989 e nº 13/2012) [VERIFICAR FONTE OFICIAL]', g.naoConferida && 'há alíquota ou dispensa cadastrada e não conferida', g.ipi && `a base inclui IPI de ${brl(g.ipi)}, cuja inclusão depende da destinação da mercadoria [VERIFICAR FONTE OFICIAL]`, devolvido && `há devoluções de ${brl(devolvido)} não abatidas`].filter(Boolean);
    const firme = !!lei?.conferida && !duvidas.length;
    const ressalva = duvidas.length ? ` Ressalvas: ${duvidas.join('; ')}.` : '';
    if (!lei) add({ ...base, tipo: 'conferir', titulo: `DIFAL ${uf}: lei estadual não cadastrada`, achado: 'A cobrança do optante exige lei estadual em sentido estrito.', correcao: 'Localizar e cadastrar a lei estadual; se a exigência se apoiar somente em decreto, avaliar a restituição.', como: 'Pesquisar a lei da UF de destino e sua vigência; sem lei, avaliar medida administrativa ou judicial.', base: 'STF, Tema 1284 (a exigência depende de lei estadual em sentido estrito).' });
    if (g.semAliquota.size) add({ ...base, tipo: 'conferir', titulo: `DIFAL ${uf}: alíquota interna não cadastrada`, achado: `NCM sem alíquota interna: ${[...g.semAliquota].slice(0, 8).join(', ')}${g.semAliquota.size > 8 ? '…' : ''}.`, correcao: 'Cadastrar a alíquota interna vigente por UF e, se houver, por NCM.', como: 'Consultar a lei e o regulamento do ICMS da UF de destino.', base: fund });
    else if (pago == null) add({ ...base, tipo: 'conferir', titulo: `DIFAL ${uf}: informe o valor recolhido`, valor: g.devido, achado: `Diferencial calculado sobre ${brl(g.base)}: ${brl(g.devido)}.${ressalva}`, correcao: 'Informar o valor pago para a conciliação.', como: 'Somar as guias (DAS-e, GNRE ou guia estadual) da competência.', base: fund });
    else if (Math.abs(pago - g.devido) > TOL) add({ ...base, tipo: pago > g.devido ? (firme ? 'credito' : 'conferir') : g.naoConferida || devolvido ? 'conferir' : 'debito', titulo: `DIFAL ${uf}: recolhido ${pago > g.devido ? 'a maior' : 'a menor'}`, valor: Math.abs(pago - g.devido), achado: `Calculado ${brl(g.devido)}; recolhido ${brl(pago)}.${ressalva}`, correcao: pago > g.devido ? 'Conferir antecipação, substituição tributária, redução de base e benefícios antes do pedido.' : 'Apurar o complemento.', como: pago > g.devido ? 'Requerer a restituição à Fazenda estadual, com notas, guias e memória de cálculo.' : 'Emitir guia complementar com acréscimos legais da UF.', base: `${fund}; ${pago > g.devido ? 'CTN, arts. 165, 166 e 168.' : 'legislação estadual.'}` });
  }

  const ordem = { credito: 0, debito: 1, conferir: 2, sanear: 3, prescrito: 4 };
  return out.sort((a, b) => ordem[a.tipo] - ordem[b.tipo] || a.comp.localeCompare(b.comp) || b.valor - a.valor);
}

const Motor = { TRIB, consolidar, calcular, classificar, lerXml, diagnosticar, folhaDoExtrato, aliquotaInterestadual, REGRAS_PADRAO, CAPITAIS, EXCLUSOES_ST, exclusaoSt, mesclarRegras, vencimentoEstimado, semExpediente };
if (typeof module !== 'undefined' && module.exports) module.exports = Motor;
else raiz.Motor = Motor;
})(typeof window !== 'undefined' ? window : globalThis);
