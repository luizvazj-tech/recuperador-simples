const moldura = (titulo, conteudo) => `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${titulo} · Recuperador de Créditos do Simples</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font:15px/1.5 system-ui,sans-serif;background:#121212;color:#f1ede5;color-scheme:dark}
main{background:#1c1b19;border:1px solid #38342d;border-top:3px solid #c89752;border-radius:12px;padding:28px;width:min(360px,92vw);box-sizing:border-box}h1{font-size:19px;color:#edbd7b;margin:0 0 16px}
label{display:block;margin:10px 0}textarea{width:100%;box-sizing:border-box;font:13px monospace;padding:8px;background:#121212;color:#f1ede5;border:1px solid #38342d}a{color:#edbd7b}ol{padding-left:18px}input{width:100%;box-sizing:border-box;padding:9px;border:1px solid #38342d;border-radius:8px;font:inherit;background:#121212;color:#f1ede5}
button{width:100%;margin-top:12px;padding:10px;border:0;border-radius:8px;background:#c89752;color:#121212;font:inherit;font-weight:600}p{color:#ff8f8f}</style></head>
<body><main><h1>Recuperador de Créditos do Simples</h1>${conteudo}
</main></body></html>`;

const alerta = (aviso) => (aviso ? `<p role="alert">${aviso}</p>` : '');

export const paginaLogin = (aviso = '', configurado = true) => moldura('Acesso', `${alerta(aviso)}
${configurado ? `<form method="post" action="/entrar"><label>Usuário<input name="usuario" autocomplete="username" required maxlength="100"></label>
<label>Senha<input name="senha" type="password" autocomplete="current-password" required maxlength="200"></label><button>Entrar</button></form>` : ''}`);

export const paginaTroca = (aviso = '') => moldura('Troca de senha', `<div>Primeiro acesso: defina a senha definitiva, com 12 caracteres ou mais.</div>${alerta(aviso)}
<form method="post" action="/trocar-senha"><label>Nova senha<input name="nova" type="password" autocomplete="new-password" required minlength="12" maxlength="200"></label>
<label>Repita a nova senha<input name="repeticao" type="password" autocomplete="new-password" required minlength="12" maxlength="200"></label><button>Gerar acesso definitivo</button></form>
<form method="post" action="/sair"><button>Cancelar</button></form>`);

// A linha contém apenas letras, números e . _ @ - $ : (nome validado e hash em base64url).
export const paginaConcluir = (linha) => moldura('Concluir troca', `<div><b>Falta um passo.</b> A nova senha só passa a valer depois de cadastrada no servidor.</div>
<ol><li>Copie a linha abaixo.</li><li>No Render, abra o serviço, menu Environment.</li><li>Crie a variável <b>APP_USERS</b> com essa linha.</li><li>Apague a variável <b>APP_SENHA_INICIAL</b> e salve publicando novamente.</li></ol>
<textarea rows="4" readonly aria-label="Linha para APP_USERS">${linha.replace(/[&<>"']/g, '')}</textarea>
<a href="/">Voltar ao acesso</a>`);
