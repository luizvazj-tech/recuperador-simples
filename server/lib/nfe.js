/* NF-e: distribuição nacional (Ambiente Nacional) e consulta de situação na SEFA/PR */
import path from 'node:path';
import zlib from 'node:zlib';
import { requisitar, exigirCertificado, lerEstado, salvarEstado, gravar, registrar, tag, soap, Erro } from './util.js';
import { CHAVE_RE } from './config.js';

const NS = 'http://www.portalfiscal.inf.br/nfe';
const nsu15 = (n) => String(n).padStart(15, '0');
const HORA = 36e5;

export function envelopeDistribuicao(cfg, ultNSU) {
  const w = `${NS}/wsdl/NFeDistribuicaoDFe`;
  return soap(`<nfeDistDFeInteresse xmlns="${w}"><nfeDadosMsg><distDFeInt xmlns="${NS}" versao="1.01"><tpAmb>${cfg.ambiente}</tpAmb><cUFAutor>${cfg.uf}</cUFAutor><CNPJ>${cfg.cnpj}</CNPJ><distNSU><ultNSU>${nsu15(ultNSU)}</ultNSU></distNSU></distDFeInt></nfeDadosMsg></nfeDistDFeInteresse>`);
}

export async function distribuirNfe(cfg, { maxLotes = 10 } = {}, http = requisitar, agora = () => Date.now()) {
  exigirCertificado(cfg);
  const chaveEstado = `nfe-${cfg.ambiente}-${cfg.cnpj}`;
  const atual = lerEstado(cfg)[chaveEstado] || { ultNSU: '0', esperarAte: 0 };
  if (atual.esperarAte > agora()) throw new Erro(`A SEFAZ exige intervalo. Nova consulta após ${new Date(atual.esperarAte).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo' })}.`, 429);
  const documentos = [], resumos = [];
  let { ultNSU } = atual, esperarAte = 0, situacao = '';
  for (let lote = 0; lote < Math.min(maxLotes, 20); lote++) {
    const r = await http(cfg.urls.nfeDist, {
      metodo: 'POST', certificado: cfg.certificado, corpo: envelopeDistribuicao(cfg, ultNSU),
      cabecalhos: { 'Content-Type': `application/soap+xml; charset=utf-8; action="${NS}/wsdl/NFeDistribuicaoDFe/nfeDistDFeInteresse"` },
    });
    if (r.status !== 200) throw new Erro(`Ambiente Nacional respondeu ${r.status}`);
    const cStat = tag(r.texto, 'cStat'), motivo = tag(r.texto, 'xMotivo');
    registrar(cfg, 'NFeDistribuicaoDFe', { cnpj: cfg.cnpj, ultNSU, cStat });
    situacao = `${cStat} ${motivo}`;
    if (cStat === '656') { esperarAte = agora() + HORA; }
    if (cStat !== '137' && cStat !== '138') {
      if (cStat === '656') break;
      throw new Erro(`SEFAZ: ${situacao || 'resposta não reconhecida'}`);
    }
    for (const m of r.texto.matchAll(/<(?:[\w-]+:)?docZip\s([^>]*)>([^<]+)</g)) {
      const nsu = (m[1].match(/NSU="(\d+)"/) || [])[1], schema = (m[1].match(/schema="([^"]+)"/) || [])[1] || '';
      if (!nsu) throw new Erro('docZip sem NSU');
      const xml = zlib.gunzipSync(Buffer.from(m[2], 'base64'), { maxOutputLength: 20e6 }).toString('utf8');
      const completo = /^proc(NFe|EventoNFe)/.test(schema);
      gravar(path.join(cfg.dados, 'xml', cfg.cnpj, `nfe-${cfg.ambiente}-${nsu}.xml`), xml);
      (completo ? documentos : resumos).push({ nsu, schema, xml });
    }
    const novo = tag(r.texto, 'ultNSU'), max = tag(r.texto, 'maxNSU');
    if (novo) ultNSU = novo;
    // Estado gravado a cada lote, depois dos arquivos.
    const fim = cStat === '137' || (novo && max && BigInt(novo) >= BigInt(max));
    if (fim) esperarAte = agora() + HORA;
    salvarEstado(cfg, { ...lerEstado(cfg), [chaveEstado]: { ultNSU, esperarAte } });
    if (fim) break;
  }
  salvarEstado(cfg, { ...lerEstado(cfg), [chaveEstado]: { ultNSU, esperarAte } });
  return { situacao, ultNSU, documentos, resumos: resumos.length };
}

const CANCELADA = new Set(['101', '151', '155']);
export async function situacaoPr(cfg, chaves, http = requisitar) {
  exigirCertificado(cfg);
  if (!Array.isArray(chaves) || !chaves.length || chaves.length > 20) throw new Erro('Envie de 1 a 20 chaves por vez', 400);
  const out = [], w = `${NS}/wsdl/NFeConsultaProtocolo4`;
  for (const chave of chaves) {
    const modelo = String(chave).slice(20, 22);
    if (!CHAVE_RE.test(chave) || !chave.startsWith('41') || !['55', '65'].includes(modelo)) { out.push({ chave, erro: 'Chave inválida ou de outra UF/modelo' }); continue; }
    const r = await http(modelo === '55' ? cfg.urls.prNfe : cfg.urls.prNfce, {
      metodo: 'POST', certificado: cfg.certificado,
      cabecalhos: { 'Content-Type': `application/soap+xml; charset=utf-8; action="${w}/nfeConsultaNF"` },
      corpo: soap(`<nfeDadosMsg xmlns="${w}"><consSitNFe xmlns="${NS}" versao="4.00"><tpAmb>${cfg.ambiente}</tpAmb><xServ>CONSULTAR</xServ><chNFe>${chave}</chNFe></consSitNFe></nfeDadosMsg>`),
    });
    if (r.status !== 200) throw new Erro(`SEFA/PR respondeu ${r.status}`);
    // O primeiro cStat é o da situação do documento.
    const cStat = tag(r.texto, 'cStat');
    registrar(cfg, 'NFeConsultaProtocolo', { chave, cStat });
    if (cStat === '656') throw new Erro('SEFA/PR apontou consumo indevido. Interrompa e tente mais tarde.', 429);
    out.push({ chave, cStat, motivo: tag(r.texto, 'xMotivo'), cancelada: CANCELADA.has(cStat), autorizada: cStat === '100' || cStat === '150' });
  }
  return { itens: out };
}
