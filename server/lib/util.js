import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';

export class Erro extends Error {
  constructor(mensagem, status = 502) { super(mensagem); this.status = status; }
}

/* Requisição HTTP(S). A verificação do certificado do servidor nunca é desativada. */
export function requisitar(url, { metodo = 'GET', cabecalhos = {}, corpo, certificado, limite = 80e6, tempo = 60000 } = {}) {
  return new Promise((ok, falha) => {
    const u = new URL(url);
    if (u.protocol !== 'https:') return falha(new Erro('Somente HTTPS'));
    const req = https.request(u, {
      method: metodo,
      headers: { 'User-Agent': 'recuperador-simples/0.7', ...cabecalhos, ...(corpo ? { 'Content-Length': Buffer.byteLength(corpo) } : {}) },
      ...(certificado || {}),
    }, (res) => {
      const partes = []; let n = 0;
      res.on('data', (p) => { n += p.length; if (n > limite) req.destroy(new Erro('Resposta acima do limite')); else partes.push(p); });
      res.on('end', () => ok({ status: res.statusCode, texto: Buffer.concat(partes).toString('utf8') }));
      res.on('error', falha);
    });
    req.setTimeout(tempo, () => req.destroy(new Erro('Tempo esgotado na consulta', 504)));
    req.on('error', (e) => falha(e instanceof Erro ? e : new Erro(`Falha de conexão com ${u.hostname}: ${e.code || e.message}`)));
    req.end(corpo);
  });
}

export function json(texto, origem) {
  try { return JSON.parse(texto.replace(/^﻿/, '')); }
  catch { throw new Erro(`${origem} devolveu conteúdo que não é JSON`); }
}

export const exigirCertificado = (cfg) => {
  if (!cfg.certificado) throw new Erro('Configure CERT_PFX_PATH e CERT_PFX_PASS no arquivo .env', 409);
  if (!cfg.cnpj) throw new Erro('Configure CNPJ no arquivo .env', 409);
};

export function lerEstado(cfg) {
  const f = path.join(cfg.dados, 'estado.json');
  if (!fs.existsSync(f)) return {};
  // Arquivo corrompido interrompe a captura: recomeçar do zero geraria consumo indevido.
  return json(fs.readFileSync(f, 'utf8'), 'data/estado.json');
}

export function gravar(arquivo, conteudo) {
  fs.mkdirSync(path.dirname(arquivo), { recursive: true, mode: 0o700 });
  fs.writeFileSync(arquivo + '.tmp', conteudo, { mode: 0o600 });
  fs.renameSync(arquivo + '.tmp', arquivo);
}

export const salvarEstado = (cfg, estado) => gravar(path.join(cfg.dados, 'estado.json'), JSON.stringify(estado, null, 2));

export function registrar(cfg, servico, detalhe) {
  fs.mkdirSync(cfg.dados, { recursive: true, mode: 0o700 });
  fs.appendFileSync(path.join(cfg.dados, 'consultas.log'),
    JSON.stringify({ quando: new Date().toISOString(), servico, ambiente: cfg.ambiente, ...detalhe }) + '\n', { mode: 0o600 });
}

/* Leitura simples de elementos XML das respostas oficiais */
export const tag = (xml, nome) => (xml.match(new RegExp(`<(?:[\\w-]+:)?${nome}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${nome}>`)) || [])[1]?.trim() ?? '';

export const soap = (corpo) => `<?xml version="1.0" encoding="utf-8"?><soap12:Envelope xmlns:soap12="http://www.w3.org/2003/05/soap-envelope"><soap12:Body>${corpo}</soap12:Body></soap12:Envelope>`;
