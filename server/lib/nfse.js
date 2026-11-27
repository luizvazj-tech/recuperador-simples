/* NFS-e: API de distribuição aos contribuintes do Ambiente de Dados Nacional */
import path from 'node:path';
import zlib from 'node:zlib';
import { requisitar, exigirCertificado, lerEstado, salvarEstado, gravar, registrar, json, Erro } from './util.js';

const campo = (o, nome) => o?.[nome] ?? o?.[Object.keys(o || {}).find((k) => k.toLowerCase() === nome.toLowerCase())];
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

export async function distribuirNfse(cfg, { maxLotes = 10, pausa = 1000 } = {}, http = requisitar) {
  exigirCertificado(cfg);
  const chaveEstado = `nfse-${cfg.ambiente}-${cfg.cnpj}`;
  let nsu = Number(lerEstado(cfg)[chaveEstado]?.ultNSU || 0), situacao = '';
  const documentos = [];
  for (let lote = 0; lote < Math.min(maxLotes, 20); lote++) {
    const r = await http(`${cfg.urls.nfse}/DFe/${nsu}?cnpjConsulta=${cfg.cnpj}&lote=true`, { certificado: cfg.certificado, cabecalhos: { Accept: 'application/json' } });
    registrar(cfg, 'ADN-NFSe', { cnpj: cfg.cnpj, ultNSU: nsu, http: r.status });
    if (![200, 404].includes(r.status)) {
      throw new Erro(`ADN respondeu ${r.status}${r.status === 429 ? ': aguarde antes de repetir' : ''}`, r.status === 429 ? 429 : 502);
    }
    const j = json(r.texto, 'ADN');
    situacao = String(campo(j, 'StatusProcessamento') ?? '');
    const itens = campo(j, 'LoteDFe') || [];
    if (!itens.length) {
      if (r.status === 404 && !/NENHUM/i.test(situacao)) throw new Erro(`ADN: ${situacao || 'endereço não encontrado'}`);
      if (/REJEI/i.test(situacao)) throw new Erro(`ADN rejeitou a consulta: ${JSON.stringify(campo(j, 'Erros') || [])}`);
      break;
    }
    let maior = nsu;
    for (const d of itens) {
      const n = Number(campo(d, 'NSU')), conteudo = campo(d, 'ArquivoXml');
      if (!Number.isSafeInteger(n) || !conteudo) throw new Erro('Item do ADN em formato não reconhecido');
      const xml = zlib.gunzipSync(Buffer.from(conteudo, 'base64'), { maxOutputLength: 20e6 }).toString('utf8');
      gravar(path.join(cfg.dados, 'xml', cfg.cnpj, `nfse-${cfg.ambiente}-${n}.xml`), xml);
      documentos.push({ nsu: n, chave: String(campo(d, 'ChaveAcesso') || ''), tipo: String(campo(d, 'TipoDocumento') || ''), evento: String(campo(d, 'TipoEvento') || ''), xml });
      maior = Math.max(maior, n);
    }
    if (maior <= nsu) break;
    nsu = maior;
    salvarEstado(cfg, { ...lerEstado(cfg), [chaveEstado]: { ultNSU: nsu } });
    await espera(pausa);
  }
  return { situacao, ultNSU: nsu, documentos };
}
