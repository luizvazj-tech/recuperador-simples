export const paginaLogin = (aviso = '', configurado = true) => `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Acesso · Recuperador de Créditos do Simples</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font:15px/1.5 system-ui,sans-serif;background:#F0F9FE;color:#12213a}
main{background:#fff;border:1px solid #d6e4ee;border-radius:12px;padding:28px;width:min(360px,92vw)}h1{font-size:19px;color:#03045E;margin:0 0 16px}
label{display:block;margin:10px 0}input{width:100%;box-sizing:border-box;padding:9px;border:1px solid #b8ccda;border-radius:8px;font:inherit}
button{width:100%;margin-top:12px;padding:10px;border:0;border-radius:8px;background:#0077B6;color:#fff;font:inherit;font-weight:600}p{color:#a51d1d}</style></head>
<body><main><h1>Recuperador de Créditos do Simples</h1>${aviso ? `<p role="alert">${aviso}</p>` : ''}
${configurado ? `<form method="post" action="/entrar"><label>Usuário<input name="usuario" autocomplete="username" required maxlength="100"></label>
<label>Senha<input name="senha" type="password" autocomplete="current-password" required maxlength="200"></label><button>Entrar</button></form>` : ''}
</main></body></html>`;
