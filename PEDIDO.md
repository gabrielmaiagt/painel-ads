# Pedido: painel de anúncios (todas as ofertas)

Site em português pra acompanhar anúncios de Facebook de vários experts: o que subiu, o que foi reprovado, o que roda, o que vende, em qual conta e com o link do vídeo do lado.
Quem usa: o dono da operação (leigo em código, vê no computador e no celular) e o Claude (agente que sobe os anúncios e atualiza o painel por API/linha de comando).

## Telas
1. **Resumo** (tela inicial, dá pra ler em 10 segundos): por expert e total, com filtro de período (hoje, ontem, 7 dias, 30 dias, personalizado):
   vendas, faturamento, gasto, lucro, ROI; nº de anúncios rodando / em análise / reprovados / caídos; contas ativas x caídas; top 5 mais vendidos; avisos (conta caiu, anúncio que vendia foi reprovado, expert com só 1 conta ativa).
2. **Completa**: tabela de todos os anúncios com busca, ordenação e filtros (expert, conta, leva, status, período). Colunas: anúncio, expert, conta, leva, data de subida, status, motivo da recusa, vendas, gasto, faturamento, ROI, hook, body, CTR, links. Poder escolher colunas.
3. **Expert** (Carlão, Agatha, Xicória, Johann, Luiza Mota, Figurinhas): resumo dele, contas dele, levas e anúncios.
4. **Levas**: cada subida em grupo (ex.: "Carlão · 10/12 · Drive 09.12"): dia, expert, conta, origem (link da pasta), nº de anúncios, quantos aprovados/reprovados/rodando, vendas da leva.
5. **Contas**: de quem é, ID, BM, status (ativa/desativada/sem acesso), quando caiu e por quê, pixel, página, o que roda nela.
6. **Detalhe do anúncio**: tudo dele + histórico de status com data. Botões "Abrir vídeo (Drive)", "Ver anúncio", "Copiar link".

Botão **Copiar pro WhatsApp** nas listas filtradas: texto com negrito em *asterisco*, nome, vendas, métricas e link do vídeo.

## Regras dos dados
- Um mesmo **criativo** (vídeo) roda em vários **anúncios**, contas e campanhas. Modelar separado: `expert`, `conta`, `criativo` (nome, link do vídeo, apelidos), `leva`, `anuncio` (id do anúncio na Meta, campanha, conta, criativo, leva, status, motivo), `status_historico`, `metrica_diaria` (por anúncio), `venda`. Ranking de mais vendidos soma por criativo.
- Status: em análise, rodando, pausado, reprovado, conta caiu, programado. Se a conta cair, os anúncios dela aparecem como "conta caiu" sem apagar o status anterior.
- Campanha ativa não quer dizer anúncio rodando: vale o status do anúncio.
- **Vendas/ROI vêm da UTMify ou do webhook, nunca do pixel.** Guardar a fonte de cada número. Nunca somar as duas fontes da mesma venda/período.
- Gasto vem em dólar em algumas contas e venda em real: guardar a moeda e a cotação usada; nunca misturar sem converter.
- Sem dado = mostrar "sem dado", nunca 0. Nada de número de exemplo misturado com real. Mostrar "atualizado há X".
- body = viu 75% do vídeo ÷ views de 3s. hook = views de 3s ÷ impressões.
- Fuso America/Sao_Paulo.

## Como o Claude atualiza
API com token (em variável de ambiente) e uma linha de comando simples em `scripts/`, que aceita JSON, pode rodar de novo sem duplicar (chave = id do anúncio) e tem teste sem gravar (`--dry-run`):
criar leva com anúncios; mudar status/motivo em lote; mudar status de conta; gravar métricas diárias; gravar vendas por criativo num período; pôr link de vídeo. Documentar com exemplos curtos em `COMO-ATUALIZAR.md`.

## Webhook do gateway
- `POST /webhook/:gateway` com segredo por gateway. Começar por **Kirvano**; deixar fácil somar outros (ex.: Cakto). Conferir o formato na documentação oficial, não inventar campos.
- Não duplicar a mesma venda (id do pedido); tratar aprovado, reembolso e chargeback.
- Ligar a venda ao anúncio pela UTM. Padrão atual: `utm_campaign={{campaign.name}}|{{campaign.id}}`, `utm_medium={{adset.name}}|{{adset.id}}`, `utm_content={{ad.name}}|{{ad.id}}`. Usar o id depois do último `|`; se não achar, tentar nome/apelido; se não achar, cair em "vendas sem anúncio" (tela pra ligar na mão).
- **Não guardar dado pessoal do comprador** (nome, e-mail, telefone, CPF, cartão), nem no log: só pedido, produto, valor, status, data e UTMs.

## Técnico
- Nesta pasta (`painel-ads/`). Node + TypeScript, front simples e rápido. **Hospedagem: Netlify** (não Railway): site + Netlify Functions, com banco que persiste de verdade (Postgres: Netlify Database ou equivalente gratuito; conferir na documentação oficial atual). SQLite em arquivo NÃO serve, porque Functions não guardam arquivo. Tem que rodar local com um comando. O webhook precisa gravar a venda antes de responder 200. Deixar `netlify.toml`, migrações e `DEPLOY.md` prontos, com a lista das variáveis de ambiente.
- Login com senha por variável de ambiente; tudo protegido menos o webhook. `.env.example` sem valores reais; `.env` e banco no `.gitignore`.
- Tema escuro, limpo, números grandes no resumo, verde/vermelho/amarelo por status (com texto, não só cor), bom no celular.

## Dados iniciais
Importar o que der de `../ofertas/*.md` e `../ofertas/scripts/*.cfg.js` (só leitura; o diário mais recente está em cima em `diario.md` e ganha quando algo conflitar). O que estiver ambíguo vai pra uma lista `PENDENCIAS.md`, sem chutar.

## Limites
- Não alterar nada fora de `painel-ads/`. Não mexer em Lauth, Facebook, UTMify ou contas de anúncio.
- Não publicar, não fazer deploy, não criar conta em serviço e não dar commit/push sem o dono pedir.

## Pronto quando
Roda local; as 6 telas funcionam com os dados importados; reimportar não duplica; testes cobrem duplicidade do webhook, reembolso, ligação por UTM e soma por criativo; conferido no tamanho de celular e computador. No fim, responder em português simples: como abrir, o que ficou pronto e o que falta.

## Adendo do dono (10/12)
- **Todos os experts vendem pela Kirvano.** Só Kirvano por enquanto; separar por expert pelo produto/oferta (tabela editável produto/oferta → expert + operação), e pela UTM/anúncio quando bater.
- **Carlão tem duas operações: Brasil (R$) e Dólar (US$).** Ter `operacao` (BR / Dólar) no anúncio, na campanha e na venda; filtro e totais separados em todas as telas, mais o total convertido em R$ com a cotação mostrada. Anúncio de dólar = link com `/usd` ou nome com "dolar/dólar/MUNDO". Venda de dólar = produto/oferta e moeda que a Kirvano mandar; se não der pra saber, vai pra "operação não identificada", sem chutar. Conta de anúncio ser em US$ NÃO quer dizer operação dólar (as contas BR também gastam em US$).
- Carlão dólar: na Kirvano é outro produto, com nome quase igual ao brasileiro e final "| USD" (a confirmar). Ordem pra decidir a operação da venda: moeda/produto da Kirvano → UTM do anúncio.

### Produtos vistos na Kirvano (negócio PHSC SOLUCOES DIGITAIS, 10/12) — semente da tabela produto → expert + operação
| Expert | Brasil | Dólar (aba USD) |
|---|---|---|
| Carlão | App do Paizão; Receitinhas Fit do Paizão | App do Paizão \| USD; Receitinhas Fit do Paizão \| USD |
| Agatha | ASFIT Embaixadora; Asfit - Além do shape | ASFIT Embaixadora \| USD; Asfit - Além do shape \| USD; e uma "Asfit - Além do shape" SEM "USD" no nome |
| Xicória | Manual do Hormônio \| Xicória \| LT; Xicoria Team \| Consultoria Esportiva; Xicoria Team | Manual do Hormônio \| Xicória \| LT \| USD; Xicoria Team \| Consultoria Esportiva \| USD |
| Johann | MÉTODO +5 - JOHANN SCHATZ - APP | – |
| Luiza Mota | Xo Pança Furacão | – |
- Por causa daquela "Asfit" sem USD no nome: decidir por **moeda/ID do produto**, não só pelo nome. Mais experts além do Carlão têm produto em dólar.
- "Telemedicina" e "Telemedicina | USD" são da **Xicória** (confirmado pelo dono). O negócio tem outros produtos (Botfai, Orienta, Cinta Natural, Modo ..., outros Teams) que NÃO são desses experts: ignorar/"fora dos experts", sem somar nos totais.
- Existem outros negócios na Kirvano: "APP DO PAIZAO" e "JOHANN SCHATZ - MAIS CINCO" (não conferidos; podem precisar de webhook próprio).
- Dashs da UTMify por expert (de onde o Claude lê vendas/ROI): Carlão = pedro bala; Johann = pedro bala 2 (provável, tem webhook "johan"); Agatha = famous; Xicória = xique; Luiza Mota = xo; Figurinhas = 01. Cada dash recebe mais de um webhook da Kirvano, então o painel deve aceitar o webhook de **vários negócios** da Kirvano ao mesmo tempo (um segredo por negócio), sem duplicar venda.
