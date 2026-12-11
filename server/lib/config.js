import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import tls from 'node:tls';
import { lerUsuarios } from './auth.js';

export const CNPJ_RE = /^[0-9A-Z]{12}\d{2}$/; // aceita o CNPJ alfanumérico
export const CHAVE_RE = /^\d{6}[0-9A-Z]{12}\d{26}$/;

export function lerEnv(arquivo, alvo = process.env) {
  if (!fs.existsSync(arquivo)) return;
  for (const linha of fs.readFileSync(arquivo, 'utf8').split(/\r?\n/)) {
    const m = linha.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && alvo[m[1]] === undefined) alvo[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2');
  }
}

export function configurar(env = process.env) {
  const ambiente = env.AMBIENTE === '1' ? '1' : '2';
  const host = env.HOST || (env.RENDER ? '0.0.0.0' : '127.0.0.1');
  const web = !['127.0.0.1', 'localhost', '::1'].includes(host);
  const { usuarios, avisos } = lerUsuarios(env);
  const cfg = {
    web, usuarios, avisos,
    // Acesso sem senha, só na internet, onde o certificado nunca é carregado.
    livre: web && String(env.APP_ACESSO_LIVRE || '').toLowerCase() === 'sim',
    // Em hospedagem gratuita o disco é apagado a cada reinício; só DATA_PERSISTENTE=sim (disco persistente) o torna duradouro.
    persistente: !web || String(env.DATA_PERSISTENTE || '').toLowerCase() === 'sim',
    porta: Number(env.PORT || 3000),
    host,
    token: env.APP_TOKEN || crypto.randomBytes(24).toString('base64url'),
    tokenGerado: !env.APP_TOKEN,
    cnpj: String(env.CNPJ || '').toUpperCase().replace(/[^0-9A-Z]/g, ''),
    uf: /^\d{2}$/.test(env.UF_AUTOR || '') ? env.UF_AUTOR : '41',
    ambiente,
    dados: path.resolve(env.DATA_DIR || './data'),
    certificado: null,
    urls: {
      bcb: 'https://api.bcb.gov.br/dados/serie/bcdata.sgs.4390/dados',
      ncm: 'https://portalunico.siscomex.gov.br/classif/api/publico/nomenclatura/download/json',
      ibge: 'https://servicodados.ibge.gov.br/api/v2/cnae/subclasses',
      nfeDist: ambiente === '1'
        ? 'https://www1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx'
        : 'https://hom1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx',
      nfse: ambiente === '1'
        ? 'https://adn.nfse.gov.br/contribuintes'
        : 'https://adn.producaorestrita.nfse.gov.br/contribuintes',
      prNfe: ambiente === '1'
        ? 'https://nfe.sefa.pr.gov.br/nfe/NFeConsultaProtocolo4'
        : 'https://homologacao.nfe.sefa.pr.gov.br/nfe/NFeConsultaProtocolo4',
      prNfce: ambiente === '1'
        ? 'https://nfce.sefa.pr.gov.br/nfce/NFeConsultaProtocolo4'
        : 'https://homologacao.nfce.sefa.pr.gov.br/nfce/NFeConsultaProtocolo4',
    },
  };
  // Na internet o certificado não é carregado: não há guarda segura nem disco persistente.
  if (env.CERT_PFX_PATH && web) cfg.avisos.push('Certificado ignorado: consultas com certificado só funcionam no uso local');
  if (env.CERT_PFX_PATH && !web) {
    cfg.certificado = { pfx: fs.readFileSync(env.CERT_PFX_PATH), passphrase: env.CERT_PFX_PASS || '' };
    try { tls.createSecureContext(cfg.certificado); }
    catch (e) { throw new Error(`Certificado não pôde ser aberto (${e.message}). Confira a senha; arquivos PFX com cifra antiga precisam ser reexportados.`); }
    if (env.EXTRA_CA_FILE) cfg.certificado.ca = [...tls.rootCertificates, fs.readFileSync(env.EXTRA_CA_FILE, 'utf8')];
  }
  if (cfg.cnpj && !CNPJ_RE.test(cfg.cnpj)) throw new Error('CNPJ inválido no .env');
  return cfg;
}
