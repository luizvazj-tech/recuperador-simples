/* Fontes públicas, sem certificado: Banco Central, Siscomex e IBGE */
import fs from 'node:fs';
import path from 'node:path';
import { requisitar, json, gravar, Erro } from './util.js';

const mesAtual = (agora) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' }).format(agora).slice(0, 7);

/* Taxas em centésimos de ponto percentual. O mês em curso é parcial e fica fora. */
export async function selic(cfg, http = requisitar, agora = new Date()) {
  const hoje = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo' }).format(agora);
  const r = await http(`${cfg.urls.bcb}?formato=json&dataInicial=01/01/2021&dataFinal=${hoje}`);
  if (r.status !== 200) throw new Erro(`Banco Central respondeu ${r.status}`);
  const taxas = {}, atual = mesAtual(agora);
  for (const { data, valor } of json(r.texto, 'Banco Central')) {
    const m = String(data).match(/^\d{2}\/(\d{2})\/(\d{4})$/), v = Number(valor);
    if (!m || !Number.isFinite(v) || v < 0 || v > 10) throw new Erro('Formato inesperado na série 4390');
    const k = `${m[2]}-${m[1]}`;
    if (k < atual) taxas[k] = Math.round(v * 100);
  }
  if (!Object.keys(taxas).length) throw new Erro('Série 4390 sem dados');
  return { fonte: 'Banco Central, SGS 4390', consultadoEm: agora.toISOString(), taxas };
}

let ncmCache = null;
export const limparCacheNcm = () => { ncmCache = null; };

async function tabelaNcm(cfg, http) {
  if (ncmCache && Date.now() - ncmCache.lida < 864e5) return ncmCache;
  const arquivo = path.join(cfg.dados, 'ncm.json');
  let bruto, origem = 'Siscomex';
  try {
    const r = await http(cfg.urls.ncm);
    if (r.status !== 200) throw new Erro(`Siscomex respondeu ${r.status}`);
    bruto = json(r.texto, 'Siscomex');
    gravar(arquivo, r.texto);
  } catch (e) {
    if (!fs.existsSync(arquivo)) throw e;
    bruto = json(fs.readFileSync(arquivo, 'utf8'), 'data/ncm.json');
    origem = `cópia local de ${fs.statSync(arquivo).mtime.toISOString().slice(0, 10)}`;
  }
  const lista = bruto?.Nomenclaturas;
  if (!Array.isArray(lista) || !lista.length) throw new Erro('Tabela NCM em formato não reconhecido');
  const mapa = new Map();
  for (const n of lista) {
    const c = String(n.Codigo || '').replace(/\D/g, '');
    if (c.length === 8) mapa.set(c, { descricao: n.Descricao, inicio: iso(n.Data_Inicio), fim: iso(n.Data_Fim) });
  }
  ncmCache = { lida: Date.now(), mapa, origem, atualizacao: bruto.Data_Ultima_Atualizacao_NCM || '' };
  return ncmCache;
}
const iso = (d) => { const m = String(d || '').match(/^(\d{2})\/(\d{2})\/(\d{4})$/); return m ? `${m[3]}-${m[2]}-${m[1]}` : ''; };

export async function validarNcm(cfg, codigos, http = requisitar) {
  if (!Array.isArray(codigos) || !codigos.length || codigos.length > 5000) throw new Erro('Informe de 1 a 5000 códigos', 400);
  const t = await tabelaNcm(cfg, http);
  return {
    origem: t.origem, atualizacao: t.atualizacao,
    itens: [...new Set(codigos.map((c) => String(c).replace(/\D/g, '')))].map((c) => ({ codigo: c, encontrado: t.mapa.has(c), ...(t.mapa.get(c) || {}) })),
  };
}

export async function cnae(cfg, codigo, http = requisitar) {
  const c = String(codigo).replace(/\D/g, '');
  if (c.length !== 7) throw new Erro('A subclasse CNAE tem 7 dígitos', 400);
  const r = await http(`${cfg.urls.ibge}/${c}`);
  if (r.status !== 200) throw new Erro(`IBGE respondeu ${r.status}`);
  const j = json(r.texto, 'IBGE'), s = Array.isArray(j) ? j[0] : j;
  if (!s?.id) throw new Erro('Subclasse não encontrada', 404);
  return { codigo: String(s.id), descricao: s.descricao, classe: s.classe?.descricao || '', atividades: s.atividades || [], observacoes: s.observacoes || [] };
}
