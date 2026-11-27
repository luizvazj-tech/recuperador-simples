/* Consulta a opção pelo Simples no arquivo "Simples" dos dados abertos do CNPJ (já descompactado).
   Uso: npm run cnpj-simples -- caminho/do/arquivo.csv 12345678000190 [outros CNPJ] */
import fs from 'node:fs';
import readline from 'node:readline';
import { pathToFileURL } from 'node:url';

const data = (d) => (/^\d{8}$/.test(d) && d !== '00000000' ? `${d.slice(6)}/${d.slice(4, 6)}/${d.slice(0, 4)}` : '');

export async function consultar(arquivo, cnpjs) {
  const raizes = new Set(cnpjs.map((c) => c.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 8)));
  if (!raizes.size || [...raizes].some((r) => r.length !== 8)) throw new Error('Informe CNPJ com ao menos 8 posições');
  const achados = {};
  for await (const linha of readline.createInterface({ input: fs.createReadStream(arquivo, 'latin1'), crlfDelay: Infinity })) {
    const c = linha.split(';').map((v) => v.replace(/^"|"$/g, ''));
    if (!raizes.has(c[0])) continue;
    achados[c[0]] = { optanteSimples: c[1], opcao: data(c[2]), exclusao: data(c[3]), optanteMei: c[4], opcaoMei: data(c[5]), exclusaoMei: data(c[6]) };
  }
  return achados;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [arquivo, ...cnpjs] = process.argv.slice(2);
  if (!arquivo || !cnpjs.length) { console.error('Uso: npm run cnpj-simples -- arquivo.csv CNPJ [CNPJ...]'); process.exit(1); }
  const r = await consultar(arquivo, cnpjs);
  console.log(Object.keys(r).length ? JSON.stringify(r, null, 2) : 'Nenhuma das raízes consta no arquivo.');
}
