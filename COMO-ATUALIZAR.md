# Como atualizar o painel

O painel recebe JSON em `POST /api/atualizar` com o cabeçalho `Authorization: Bearer <API_TOKEN>`. Use uma operação ou uma lista de operações. Uma lista é gravada inteira ou desfeita inteira se houver erro. A CLI usa o mesmo endpoint.

```sh
npm run atualizar -- atualizacao.json --dry-run
npm run atualizar -- atualizacao.json
cat atualizacao.json | npm run atualizar -- -
```

A CLI lê `API_TOKEN` e `PAINEL_URL` do ambiente ou de `.env`. O endereço padrão é `http://127.0.0.1:3000`. Na API, o teste usa `?dry-run=1`. A resposta do teste mostra `"gravado":false`.

Os exemplos abaixo usam IDs ilustrativos. Os IDs da Meta devem ser passados como texto. Envie lançamentos e métricas com datas de São Paulo.

## Criar ou reenviar uma leva

```json
{
  "op": "criarLeva",
  "id": "carlao-1012-drive",
  "expert": "carlao",
  "conta": "2371988910274423",
  "nome": "Carlão · 10/12 · Drive 09.12",
  "data": "2026-12-10",
  "origem": "https://drive.google.com/drive/folders/EXEMPLO",
  "anuncios": [
    {
      "metaId": "123456789012345",
      "nome": "Exemplo v1",
      "criativoId": "carlao/exemplo-v1",
      "criativoNome": "Exemplo v1",
      "campanha": "Exemplo | Dólar",
      "operacao": "Dólar",
      "status": "em análise",
      "video": "https://drive.google.com/file/d/EXEMPLO/view",
      "apelidos": ["Exemplo editado"]
    }
  ]
}
```

Reutilize o mesmo `criativoId` em todas as cópias do mesmo vídeo. Quando já houver uma linha importada do diário, abra o detalhe e envie seu **ID interno** como `importadoId`, seu **ID do criativo** como `criativoId` e o ID real da Meta como `metaId`. Assim o envio completa a linha histórica. Use `statusAnuncios` para mudanças de status após a criação.

`operacao` aceita `BR` ou `Dólar`. Sem o campo, o painel reconhece `/usd` no `link` e as palavras “dolar”, “dólar” e “MUNDO” nos nomes. Os experts são `carlao`, `agatha`, `xicoria`, `johann`, `luiza` e `figurinhas`.

## Atualizar status e vídeo

```json
[
  {"op":"statusAnuncios","anuncios":[{"metaId":"123456789012345","status":"reprovado","motivo":"Motivo mostrado na Meta","em":"2026-12-10T13:45:00-03:00"}]},
  {"op":"statusConta","conta":"2371988910274423","status":"sem acesso","data":"2026-12-10","motivo":"Acesso removido"},
  {"op":"linkVideo","criativoId":"carlao/exemplo-v1","video":"https://drive.google.com/file/d/EXEMPLO/view"}
]
```

Quando uma conta cai, o painel mantém o status original do anúncio no detalhe e mostra “conta caiu” nas listas. A data de mudança é opcional.

## Gravar métricas, vendas UTMify e cotação

```json
[
  {"op":"metricas","linhas":[
    {"metaId":"123456789012345","data":"2026-12-10","gasto":20.5,"moeda":"USD","cotacao":5.4,"impressoes":2000,"views3":650,"views75":200,"cliques":48,"fonte":"Meta · relatório de anúncios"}
  ]},
  {"op":"vendasCriativo","criativoId":"carlao/exemplo-v1","inicio":"2026-12-10","fim":"2026-12-10","operacao":"Dólar","vendas":4,"faturamentoBRL":420.5,"fonte":"pedro bala · Relatório de UTMs"},
  {"op":"cotacao","data":"2026-12-10","moeda":"USD","cotacao":5.4,"fonte":"Cotação utilizada pela operação"}
]
```

Envie a linha diária completa quando corrigir métricas. Uma segunda gravação substitui a linha do mesmo anúncio e dia. Use `null` ou omita números desconhecidos e registre a moeda original. A cotação de métricas pertence à linha diária. A operação `cotacao` serve para vendas do webhook por dia de pagamento e moeda, inclusive vendas já gravadas.

Envie vendas da UTMify por criativo, operação e período inclusivo. Para corrigir o total, reenvie o mesmo intervalo. Intervalos sobrepostos são rejeitados na mesma operação. O painel usa o agregado somente em filtros que incluem todo o intervalo e dá prioridade à UTMify sobre pedidos Kirvano do mesmo criativo, operação e dias cobertos. Prefira intervalos de um dia para preservar os filtros “Hoje” e “Ontem”. O faturamento agregado é em reais, já convertido na fonte. Os agregados ficam no criativo, no expert e no resumo, pois o relatório não informa para qual cópia atribuir cada venda.

Dashboards relatados pelo dono

| Expert | UTMify |
|---|---|
| Carlão | pedro bala |
| Agatha | famous |
| Xicória | xique |
| Johann | pedro bala 2 (provável, conferir) |
| Luiza Mota | xo |
| Figurinhas | 01 |

## Editar o mapa da Kirvano

Abra **Vendas da Kirvano** para vincular uma venda a um anúncio ou editar uma regra de produto/oferta. A API aceita a mesma edição.

```json
{"op":"produtoOferta","tipo":"oferta","codigo":"ID-DA-OFERTA","expert":"xicoria","operacao":"Dólar"}
```

Use `tipo: "produto"` para ID do produto, `tipo: "oferta"` para ID da oferta ou `tipo: "nome"` para a combinação exata de moeda e nome, por exemplo `USD|Asfit - Além do shape`. O painel usa a oferta primeiro, depois o produto e depois a combinação de moeda e nome. A UTM faz o vínculo com o anúncio e serve de apoio na classificação quando os dados do produto não bastam. As regras atualizadas também são aplicadas às vendas já recebidas.

Se um pedido da Kirvano ainda estiver sem criativo e houver um agregado UTMify para o mesmo expert, operação e dia, o pedido fica disponível para revisão e aguarda atribuição antes de entrar no mesmo total. Isso evita somar uma venda que já pode estar no agregado.

## Preencher os links de um anúncio

Abra o detalhe do anúncio e escolha **Editar links**. Em **Link público do Facebook**, cole a URL exata do anúncio da Biblioteca da Meta ou de uma publicação pública do Facebook. Confira esse link em uma janela anônima antes de salvar. Links do Gerenciador de Anúncios recebem erro. O link do criativo aponta para o arquivo no Drive ou para o site de prévia. O site de destino é a página para a qual o anúncio envia o visitante.

Na API, envie só os campos que quiser alterar. Use `null` para limpar um campo. A alteração de `video` vale para todas as cópias do mesmo criativo.

```json
{
  "op": "linksAnuncio",
  "metaId": "123456789012345",
  "facebook": "https://www.facebook.com/ads/library/?id=987654321098765",
  "video": "https://drive.google.com/file/d/EXEMPLO/view",
  "destino": "https://exemplo.com/oferta"
}
```

Para registros históricos sem ID Meta, use `importadoId` com o ID interno exibido no detalhe.

No painel, **Desempenho por criativo** usa o custo registrado e a fonte de vendas do período. Para mostrar **Não vendeu**, envie um agregado UTMify com `vendas: 0` para o mesmo intervalo selecionado e com a mesma abrangência da operação. O painel exibe **Vendas sem dado** quando a fonte ainda não informou vendas. Informe a meta de CPA no painel para destacar os criativos acima dela.

Para reprocessar vendas Kirvano que ainda estão sem anúncio, envie `{"op":"reprocessarVendas"}` pela API. O comando reaplica a atribuição e atualiza expert e operação, preservando os vínculos manuais. Use `--dry-run` para conferir as contagens antes de gravar. A resposta discrimina os motivos das vendas sem anúncio de hoje em São Paulo, ou de outra data informada em `data`.

## Dia da reprovação para o WhatsApp

Em `statusAnuncios`, envie o campo opcional **`reprovadoEm`** em cada anúncio reprovado. Use data e hora ISO 8601, com `Z` ou um fuso explícito como `-03:00`. A tela **Reprovados** usa a data em `America/Sao_Paulo`. Sem esse campo, a reprovação fica no histórico do anúncio e não entra na mensagem diária. Passe a hora só quando a reprovação puder ser confirmada naquele dia. Uma lista de anúncios que já estavam reprovados ao consultar a conta não confirma a data da reprovação.

```json
{
  "op": "statusAnuncios",
  "anuncios": [
    {"metaId": "123456789012345", "status": "reprovado", "reprovadoEm": "2026-12-11T13:45:00-03:00"}
  ]
}
```

Para corrigir uma reprovação já registrada, reenvie o mesmo `metaId` com o status `reprovado` e a hora correta em `reprovadoEm`. O motivo já registrado é mantido quando `motivo` é omitido. A tela agrupa cópias com o mesmo nome e link dentro de cada expert.
