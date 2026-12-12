const head = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Painel de anúncios</title><link rel="stylesheet" href="/estilo.css"></head>`;
export const loginPage = (message = '') => head+`<body class="login"><main class="login-card"><div class="brand-mark">▥</div><h1>Painel de anúncios</h1><p class="muted">Entre com a senha da operação.</p><form action="/entrar" method="post"><label for="senha">Senha</label><input id="senha" name="senha" type="password" autocomplete="current-password" required autofocus>${message ? '<p class="bad" role="alert">'+message+'</p>' : ''}<button class="primary">Entrar</button></form></main></body></html>`;
export const shell = head+`<body><a class="skip" href="#principal">Ir para o conteúdo</a><div class="app">
<aside class="sidebar"><a class="brand" href="/"><span class="brand-mark">▥</span><span>Painel Ads<small>GESTÃO DE TRÁFEGO</small></span></a>
<nav id="nav" aria-label="Navegação"></nav><form action="/sair" method="post"><button class="logout">↪ <span>Sair</span></button></form></aside>
<main id="principal" tabindex="-1"><header id="header"></header><div id="content" aria-live="polite"><p class="muted">Carregando painel…</p></div></main></div>
<div id="toast" role="status"></div><script type="module" src="/app.js"></script></body></html>`;
