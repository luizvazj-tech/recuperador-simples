/* Registro de análises: guarda número, data, documentos listados, faltantes e resultados.
   Não guarda o conteúdo dos documentos (XML e PDF). Arquivo único em DATA_DIR. */
import fs from 'node:fs';
import path from 'node:path';
import { Erro } from './util.js';

export const MAX_ANALISES = 200, MAX_DOCUMENTOS = 3000, MAX_FALTANTES = 300;
const txt = (v, n = 300) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, n);
const num = (v) => (Number.isFinite(+v) ? Math.round(+v) : 0);

/* Aceita apenas valores simples, com tamanho limitado. */
export function limpar(d) {
  if (!d || typeof d !== 'object') throw new Erro('Análise inválida', 400);
  const lista = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);
  const cnpj = txt(d.cnpjRaiz, 14).toUpperCase().replace(/[^0-9A-Z]/g, '');
  const docs = lista(d.documentos, MAX_DOCUMENTOS).map((x, i) => ({
    n: i + 1, tipo: txt(x?.tipo, 40), ident: txt(x?.ident, 120), competencia: txt(x?.competencia, 7),
    situacao: ['ok', 'alerta', 'erro'].includes(x?.situacao) ? x.situacao : 'alerta', detalhe: txt(x?.detalhe, 300),
  }));
  if (!docs.length) throw new Erro('A análise não tem documentos: importe ao menos um antes de salvar', 400);
  return {
    empresa: txt(d.empresa, 150), cnpjRaiz: cnpj.length === 8 ? cnpj : '', observacao: txt(d.observacao, 500), ficticio: !!d.ficticio,
    versao: txt(d.versao, 20), competencias: lista(d.competencias, 120).map((c) => txt(c, 7)),
    documentos: docs,
    faltantes: lista(d.faltantes, MAX_FALTANTES).map((x) => ({ modulo: txt(x?.modulo, 60), documento: txt(x?.documento, 200), motivo: txt(x?.motivo, 300), como: txt(x?.como, 300) })),
    modulos: lista(d.modulos, 20).map((x) => ({ modulo: txt(x?.modulo, 60), suficiencia: ['apta', 'parcial', 'insuficiente'].includes(x?.suficiencia) ? x.suficiencia : 'insuficiente', nota: txt(x?.nota, 300) })),
    resultados: lista(d.resultados, 40).map((x) => ({ rotulo: txt(x?.rotulo, 80), valor: num(x?.valor), situacao: txt(x?.situacao, 60), unidade: x?.unidade === 'quantidade' ? 'quantidade' : 'centavos' })),
  };
}

export function criarArmazem(dir) {
  const arq = path.join(dir, 'analises.json');
  const ler = () => {
    try { const j = JSON.parse(fs.readFileSync(arq, 'utf8')); return { proximo: Math.max(1, num(j.proximo)), itens: Array.isArray(j.itens) ? j.itens : [] }; }
    catch { return { proximo: 1, itens: [] }; }
  };
  const gravar = (e) => {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const tmp = `${arq}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(e), { mode: 0o600 });
    fs.renameSync(tmp, arq);
  };
  const resumo = (a) => ({
    numero: a.numero, codigo: a.codigo, criadaEm: a.criadaEm, usuario: a.dono, empresa: a.empresa, cnpjRaiz: a.cnpjRaiz, observacao: a.observacao,
    ficticio: a.ficticio, versao: a.versao, documentos: a.documentos.length, faltantes: a.faltantes.length,
    invalidos: a.documentos.filter((x) => x.situacao === 'erro').length, resultados: a.resultados,
  });
  return {
    listar: (dono) => ler().itens.filter((a) => a.dono === dono).map(resumo).sort((x, y) => y.numero - x.numero),
    obter(dono, numero) {
      const a = ler().itens.find((x) => x.dono === dono && x.numero === num(numero));
      if (!a) throw new Erro('Análise não encontrada', 404);
      return a;
    },
    criar(dono, dados, agora = new Date()) {
      const e = ler(), nova = limpar(dados);
      if (e.itens.filter((a) => a.dono === dono).length >= MAX_ANALISES) throw new Erro(`Limite de ${MAX_ANALISES} análises: exclua alguma antes de salvar`, 409);
      const numero = e.proximo++;
      const a = { numero, codigo: `AN-${String(numero).padStart(4, '0')}`, criadaEm: agora.toISOString(), dono, ...nova };
      e.itens.push(a); gravar(e);
      return resumo(a);
    },
    excluir(dono, numero) {
      const e = ler(), n = num(numero), i = e.itens.findIndex((x) => x.dono === dono && x.numero === n);
      if (i < 0) throw new Erro('Análise não encontrada', 404);
      const [a] = e.itens.splice(i, 1); gravar(e);
      return { excluida: a.codigo };
    },
  };
}
