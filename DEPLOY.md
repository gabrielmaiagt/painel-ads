# Deploy do Painel Ads no Netlify

A hospedagem usa Netlify Functions e Postgres persistente no Neon. O plano gratuito do Neon inclui Postgres e serve como ponto de partida. Confira as cotas do projeto e do Netlify antes de ativar o tráfego real. O Netlify Database também oferece Postgres e cobra créditos pelo uso de computação e banda. [Plano gratuito do Neon](https://neon.com/blog/neon-free-plan-1-gb-per-project), [Netlify Database](https://docs.netlify.com/build/data-and-storage/netlify-database/).

## Preparação no computador do dono

1. Use Node 24 ou superior. Na pasta `painel-ads`, rode `npm ci`.
2. Para usar só no computador, rode `npm start`. O comando cria `.env` caso ainda não exista, cria o Postgres local em `dados/postgres/`, aplica as migrações e importa os dados disponíveis. Abra **http://127.0.0.1:3000**. A senha é o valor de `PAINEL_SENHA` em `.env`.
3. Com o dono, crie ou escolha um projeto Neon. No painel do Neon, copie a URL Postgres com pool no menu **Connect**. Use TLS com verificação de certificado, por exemplo `sslmode=verify-full`. Use um banco separado para testes e previews. [Conexão Neon a partir de Node](https://neon.com/docs/guides/node).
4. Configure temporariamente `DATABASE_URL` no ambiente do terminal, apontando ao banco que será usado em produção. Rode `npm run migrar` e, na pasta que tem `../ofertas` disponível, `npm run importar`. O primeiro comando aplica os SQL de `migrations/` por ordem. O segundo pode ser repetido e preserva os dados já atualizados pelo painel. A URL pode ser retirada do ambiente do terminal depois da importação.
5. Quando o dono autorizar publicar, configure o projeto Netlify com **base directory** `painel-ads` se o repositório tiver essa subpasta, ou a raiz se o projeto estiver num repositório próprio. `netlify.toml` publica `public/` e empacota as Functions de `netlify/functions/`. Configure as variáveis no Netlify com escopo **Functions**. [Configuração de Functions](https://docs.netlify.com/build/functions/configuration/).

## Variáveis

| Variável | Uso |
|---|---|
| `DATABASE_URL` | URL Postgres de produção com pool e TLS. Obrigatória nas Functions. O modo local usa Postgres embutido quando estiver vazia. |
| `PAINEL_SENHA` | Senha de entrada no painel. |
| `SESSION_SECRET` | Segredo aleatório dedicado para assinar a sessão. Use um valor distinto da senha em produção. |
| `API_TOKEN` | Token usado pela linha de comando e por `POST /api/atualizar`. |
| `KIRVANO_NEGOCIOS` | JSON que liga cada identificador de negócio ao seu segredo. |
| `KIRVANO_TOKEN` | Compatibilidade opcional com um negócio chamado `kirvano`. |
| `PAINEL_URL` | Endereço do painel para a CLI. Configure no terminal do Claude. |
| `PORT`, `HOST` | Opcionais e exclusivos do servidor local. |

Formato de `KIRVANO_NEGOCIOS` com valores ilustrativos

```json
{"phsc":"SEGREDO_PHSC","app-do-paizao":"SEGREDO_PAIZAO","johann-mais-cinco":"SEGREDO_JOHANN"}
```

## Ativação da Kirvano após autorização

1. Em cada negócio, cadastre a URL `https://SEU-SITE/webhook/kirvano/IDENTIFICADOR` e o segredo daquele negócio. A rota `/webhook/kirvano` também aceita os negócios configurados e identifica o remetente pelo segredo exclusivo do cabeçalho `Security-Token`.
2. Selecione compra aprovada, reembolso, chargeback e devolução. Se houver assinaturas, inclua renovação. [Integração oficial da Kirvano](https://help.kirvano.com/hc/central-de-ajuda/articles/1765385505-configurando-integracao-via-webhook).
3. Confira a primeira venda de cada negócio no painel e o retorno HTTP 200 na Kirvano. O painel responde depois que a transação de banco confirma. O mesmo `sale_id` e número de cobrança contam uma vez, mesmo se chegarem por dois negócios ou após reenvio. Inspecione especialmente os primeiros envios depois de um período de inatividade do banco. A Kirvano tem prazo de resposta de 5 segundos e disponibiliza reenvio manual em caso de falha. [Formato oficial das notificações](https://help.kirvano.com/hc/central-de-ajuda/articles/1775656489-ex).
4. Confira no painel as operações BR e Dólar, os vínculos por UTM, o mapa de produtos dos outros negócios e as cotações por dia. Em **Vendas da Kirvano**, resolva as atribuições pendentes.

Antes de disponibilizar o endereço ao dono, rode `npm test` e `npm run check`, confira o login já no domínio definitivo e teste um reenvio e um estorno em ambiente separado. Mantenha separado o banco de produção do usado em desenvolvimento.
