import { configurar, lerEnv } from './lib/config.js';
import { criarServidor } from './app.js';

lerEnv('.env');
const cfg = configurar();
if (!['127.0.0.1', 'localhost', '::1'].includes(cfg.host) && cfg.tokenGerado) {
  console.error('Para expor o servidor fora deste computador, defina APP_TOKEN e use HTTPS na frente dele.');
  process.exit(1);
}
criarServidor(cfg).listen(cfg.porta, cfg.host, () => {
  console.log(`Recuperador em http://${cfg.host}:${cfg.porta}`);
  console.log(`Ambiente: ${cfg.ambiente === '1' ? 'PRODUÇÃO' : 'homologação'} · certificado: ${cfg.certificado ? 'carregado' : 'não configurado'}`);
  if (cfg.tokenGerado) console.log(`Senha de acesso desta execução: ${cfg.token}`);
});
