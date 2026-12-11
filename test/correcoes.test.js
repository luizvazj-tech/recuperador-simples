import { test } from 'node:test';
import assert from 'node:assert/strict';
await import('../public/motor.js');
const M = globalThis.Motor;
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

test('N1: edição do usuário em regra pré-carregada não é desfeita', () => {
  const p = M.REGRAS_PADRAO.find((x) => x.id === 'modal-SP');
  const base = { norma: p.norma, percentual: p.percentual ?? null };
  const editada = { ...p, norma: 'Minha norma', conferida: true, base };
  assert.equal(M.mesclarRegras([editada]).find((x) => x.id === p.id).norma, 'Minha norma');
  const editPct = { ...p, percentual: 99, base };
  assert.equal(M.mesclarRegras([editPct]).find((x) => x.id === p.id).percentual, 99);
  /* regra não editada acompanha a atualização da pré-carregada */
  const velha = { ...p, norma: 'Norma antiga', base: { norma: 'Norma antiga', percentual: p.percentual ?? null }, conferida: true };
  const r = M.mesclarRegras([velha]).find((x) => x.id === p.id);
  assert.deepEqual([r.norma, r.conferida, r.base.norma], [p.norma, !!p.conferida, p.norma]);
  /* editada e a pré-carregada mudou depois: mantém a edição e sinaliza */
  const ed2 = { ...p, norma: 'Minha norma', base: { norma: 'Norma antiga', percentual: p.percentual ?? null } };
  const r2 = M.mesclarRegras([ed2]).find((x) => x.id === p.id);
  assert.deepEqual([r2.norma, r2.padraoMudou], ['Minha norma', true]);
  /* novas regras pré-carregadas já nascem com a base */
  assert.ok(M.mesclarRegras([]).every((x) => x.base && x.base.norma === x.norma));
  /* regra guardada sem base (versão anterior) mantém o critério anterior e recebe a base */
  const legado = { ...p, norma: 'Lei do Paraná nº 15.562/2007, art. 3º', conferida: true };
  assert.equal(M.mesclarRegras([{ ...M.REGRAS_PADRAO[0], norma: 'x', conferida: true }])[0].norma, M.REGRAS_PADRAO[0].norma);
  assert.ok(M.mesclarRegras([legado]).find((x) => x.id === p.id).base);
});

test('N3: vencimento estimado do DAS vai ao primeiro dia útil bancário', () => {
  assert.equal(ymd(M.vencimentoEstimado('2026-10')), '2026-11-23'); /* 20/11 sexta (feriado nacional desde 2024) */
  assert.equal(ymd(M.vencimentoEstimado('2026-03')), '2026-04-20'); /* 20/04 segunda, dia útil */
  assert.equal(ymd(M.vencimentoEstimado('2026-12')), '2027-01-20'); /* quarta */
  assert.equal(ymd(M.vencimentoEstimado('2025-10')), '2025-11-21'); /* 20/11/2025, quinta, já feriado nacional */
  assert.equal(ymd(M.vencimentoEstimado('2026-05')), '2026-06-22'); /* 20/06 sábado */
  assert.equal(ymd(M.vencimentoEstimado('2026-01')), '2026-02-20'); /* Carnaval é 16 e 17/02: não afeta o dia 20 */
  assert.equal(M.semExpediente(new Date(2026, 1, 17)), true); /* Carnaval */
  assert.equal(M.semExpediente(new Date(2026, 3, 3)), true); /* Sexta-feira Santa */
  assert.equal(M.semExpediente(new Date(2026, 5, 4)), true); /* Corpus Christi */
  assert.equal(M.semExpediente(new Date(2023, 10, 20)), false); /* antes da Lei nº 14.759/2023 */
});

test('N2: venda sem código de ST decidida pelo usuário como ST também aciona o alerta de exclusão', async () => {
  const fs = await import('node:fs');
  const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(html, /const entraSt=/);
  assert.match(html, /efSt\(m,inc,n\)/);
  assert.doesNotMatch(html, /const stExcluida=\(comp,d,it\)=>isStSale/);
  /* a regra do Motor continua exigindo CEST de 7 dígitos, PR e competência a partir de 2026-03 */
  assert.ok(M.exclusaoSt('41', '2105300', '2026-03'));
  assert.equal(M.exclusaoSt('41', '2105300', '2026-02'), null);
});
