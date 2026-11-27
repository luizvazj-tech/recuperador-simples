import { configurar, lerEnv } from './lib/config.js';
import { criarServidor } from './app.js';

lerEnv('.env');
const cfg = configurar();
if (cfg.livre) console.warn('ACESSO LIVRE: o login está desativado.');
else for (const a of cfg.avisos) console.warn(a);
if (cfg.web && !cfg.livre && !cfg.usuarios.size) console.warn('Nenhum usuário configurado: o acesso ficará bloqueado.');
criarServidor(cfg).listen(cfg.porta, cfg.host, () => {
  console.log(`Recuperador em http://${cfg.host}:${cfg.porta}`);
  console.log(`Ambiente: ${cfg.ambiente === '1' ? 'PRODUÇÃO' : 'homologação'} · certificado: ${cfg.certificado ? 'carregado' : 'não configurado'}`);
  if (!cfg.web && !cfg.usuarios.size && cfg.tokenGerado) console.log(`Senha de acesso desta execução: ${cfg.token}`);
});
