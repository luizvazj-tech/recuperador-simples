/* Gera a entrada de um usuário para APP_USERS.  Uso: npm run usuario -- nome */
import readline from 'node:readline';
import { Writable } from 'node:stream';
import { gerarHash, SENHA_MINIMA } from '../server/lib/auth.js';

const nome = String(process.argv[2] || '').trim().toLowerCase();
if (!/^[a-z0-9._@-]{3,100}$/.test(nome)) { console.error('Uso: npm run usuario -- nome (letras, números, . _ @ -)'); process.exit(1); }
let oculto = false;
const saida = new Writable({ write(p, c, ok) { if (!oculto) process.stdout.write(p, c); ok(); } });
const rl = readline.createInterface({ input: process.stdin, output: saida, terminal: true });
rl.question(`Senha (mínimo de ${SENHA_MINIMA} caracteres, não será exibida): `, async (senha) => {
  rl.close(); process.stdout.write('\n');
  if (senha.length < SENHA_MINIMA) { console.error('Senha curta.'); process.exit(1); }
  console.log(`${nome}:${await gerarHash(senha)}`);
});
oculto = true;
