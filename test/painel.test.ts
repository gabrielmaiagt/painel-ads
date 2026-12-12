import test from 'node:test';
import assert from 'node:assert/strict';
import { openLocalDb } from '../src/local-db.ts';
import { migrate } from '../src/migrate.ts';
import { seed } from '../src/seed.ts';
import { update } from '../src/update.ts';
import { report } from '../src/report.ts';
import { handle } from '../src/handler.ts';

const { db,close } = openLocalDb('memory://');
await migrate(db);
test.after(close);
const range = {start:'2026-12-01',end:'2026-12-31'};
const order = (id: string, utm: string, overrides: Record<string,unknown> = {}) => ({
  event:'SALE_APPROVED',sale_id:id,created_at:'2026-12-10 12:30:00',status:'APPROVED',
  currency:'BRL',total_price:'R$ 109,90',payment:{finished_at:'2026-12-10 12:29:00'},
  products:[{id:'prod-1',offer_id:'offer-1',name:'App do Paizão'}],
  utm:{utm_content:utm,utm_campaign:'Campanha BR|900',utm_medium:'Conjunto|9001'},
  customer:{name:'Comprador de teste',email:'teste@exemplo.invalid',document:'123456',phone_number:'111111'},
  ...overrides
});
const setup = async () => {
  await db.prepare("INSERT INTO conta VALUES ('101','Primeira BM',NULL,'ativa',NULL,NULL),('102','Segunda BM',NULL,'ativa',NULL,NULL) ON CONFLICT DO NOTHING").run();
  const payload = [
    {op:'criarLeva',id:'lote1',expert:'carlao',conta:'101',nome:'Teste A',data:'2026-12-10',anuncios:[{metaId:'120249527974560157',nome:'Anúncio principal',criativoId:'mesmo',apelidos:['Vídeo A'],campanha:'Campanha BR',status:'rodando'}]},
    {op:'criarLeva',id:'lote2',expert:'carlao',conta:'102',nome:'Teste B',data:'2026-12-10',anuncios:[{metaId:'120254398535440247',nome:'Segunda cópia',criativoId:'mesmo',campanha:'Campanha B',status:'rodando'}]}
  ];
  await update(db,payload,true);
  assert.equal(await db.prepare("SELECT id FROM anuncio WHERE meta='120249527974560157'").get(),undefined);
  await update(db,payload);
  await update(db,payload);
  assert.equal(Number((await db.prepare('SELECT count(*) total FROM anuncio').get()).total),2);
  assert.equal(Number((await db.prepare('SELECT count(*) total FROM status_historico').get()).total),2);
};
process.env.KIRVANO_NEGOCIOS=JSON.stringify({phsc:'teste-a',paizao:'teste-b'});
const hook = (payload: unknown,business='phsc',token='teste-a') => handle(new Request('http://localhost/webhook/kirvano/'+business,{
  method:'POST',headers:{'Security-Token':token},body:JSON.stringify(payload)
}),() => db);
test('Webhook usa o token do negócio, deduplica entre negócios e grava antes do HTTP 200',async () => {
  await setup();
  const payload = order('PED1','Vídeo | teste | 120249527974560157');
  assert.equal((await hook(payload,'paizao','teste-a')).status,401);
  assert.equal((await hook(payload)).status,200);
  assert.equal((await hook(payload,'paizao','teste-b')).status,200);
  const saved = await db.prepare('SELECT * FROM venda WHERE order_id=?').all('PED1');
  assert.equal(saved.length,1);
  assert.equal(saved[0].ad,'120249527974560157');
  assert.equal(saved[0].business,'phsc');
  assert.equal(saved[0].operation,'BR');
  assert.doesNotMatch(JSON.stringify(saved[0]),/Comprador de teste|teste@exemplo|123456/);
});
test('UTM por alias, ranking por criativo e reembolso/chargeback sem reativação fora de ordem',async () => {
  const payload = order('PED2','Segunda cópia|número-inexistente');
  assert.equal((await hook(payload)).status,200);
  const byAlias = order('PED3','Vídeo A|777');
  assert.equal((await hook(byAlias)).status,200);
  assert.equal((await db.prepare("SELECT ad FROM venda WHERE order_id='PED3'").get()).ad,'120249527974560157');
  let totals = await report(db,range);
  assert.equal(totals.ranking.find(row=>row.id==='mesmo')?.sales,3);
  assert.equal((await hook({...payload,event:'SALE_REFUNDED',status:'REFUNDED',created_at:'2026-12-11 11:00:00'})).status,200);
  assert.equal((await hook(payload)).status,200);
  assert.equal((await hook({...byAlias,event:'SALE_CHARGEBACK',status:'CHARGEBACK',created_at:'2026-12-12 11:00:00'})).status,200);
  totals = await report(db,range);
  assert.equal(totals.ranking.find(row=>row.id==='mesmo')?.sales,1);
  const sale = await db.prepare("SELECT status,day FROM venda WHERE order_id='PED2'").get();
  assert.deepEqual(sale,{status:'REFUNDED',day:'2026-12-10'});
});
test('Separação BR/USD, cotação, mapa por moeda e prioridade UTMify',async () => {
  const testSale = order('PED4','', {currency:'USD',total_price:'US$ 45,50',products:[{name:'Asfit - Além do shape'}]});
  assert.equal((await hook(testSale)).status,200);
  await update(db,{op:'cotacao',data:'2026-12-10',moeda:'USD',cotacao:5.2,fonte:'Teste'});
  const dólar = await report(db,range,'Dólar');
  assert.equal(dólar.experts.find(e=>e.id==='agatha')?.sales,1);
  assert.equal(dólar.totals.native.USD.revenue,45.5);
  assert.ok(Math.abs((dólar.totals.revenue ?? 0)-236.6)<0.001);
  assert.deepEqual(dólar.totals.rates,['USD × 5,2']);
  assert.equal((await hook(order('FORA','120249527974560157',{products:[{name:'Botfai'}]}))).status,200);
  await update(db,[{op:'vendasCriativo',criativoId:'mesmo',inicio:'2026-12-01',fim:'2026-12-31',operacao:'BR',vendas:7,faturamentoBRL:800,fonte:'pedro bala'},
    {op:'metricas',linhas:[{metaId:'120249527974560157',data:'2026-12-10',gasto:20,moeda:'USD',cotacao:5,impressoes:100,views3:40,views75:10,cliques:5,fonte:'Meta'}]}]);
  const br = await report(db,range,'BR');
  assert.equal(br.totals.sales,7);
  assert.equal(br.totals.spend,100);
  assert.equal(br.totals.roi,8);
  assert.equal(br.ads.find(a=>a.meta==='120249527974560157')?.hook,.4);
  assert.equal(br.ads.find(a=>a.meta==='120249527974560157')?.body,.25);
  assert.equal(br.ads.find(a=>a.meta==='120249527974560157')?.ctr,.05);
  await update(db,{op:'statusConta',conta:'101',status:'desativada',data:'2026-12-11',motivo:'Integridade'});
  assert.equal((await report(db,range)).ads.find(a=>a.meta==='120249527974560157')?.effective,'conta caiu');
  assert.equal((await db.prepare("SELECT status FROM anuncio WHERE id='120249527974560157'").get()).status,'rodando');
});
test('Importação repetida preserva chaves e mapa confirmado permanece editável',async () => {
  await seed(db,true);
  const count = async () => Number((await db.prepare('SELECT count(*) n FROM anuncio').get()).n);
  const first = await count();
  await seed(db,true);
  assert.equal(await count(),first);
  assert.ok(first>200);
  assert.equal((await db.prepare("SELECT expert FROM produto_oferta WHERE code='BRL|Telemedicina'").get()).expert,'xicoria');
  await update(db,{op:'produtoOferta',tipo:'oferta',codigo:'tele-1',expert:'xicoria',operacao:'BR'});
  assert.equal((await hook(order('TELE','',{products:[{offer_id:'tele-1',name:'Telemedicina'}]}))).status,200);
  assert.equal((await db.prepare("SELECT expert FROM venda WHERE order_id='TELE'").get()).expert,'xicoria');
});

test('Separa link público, destino e criativo e bloqueia o Gerenciador da Meta',async () => {
  const target = {op:'linksAnuncio',metaId:'120249527974560157'};
  await assert.rejects(update(db,{...target,facebook:'https://adsmanager.facebook.com/adsmanager/manage/ads?selected_ad_ids=120249527974560157'}),/link direto/);
  await assert.rejects(update(db,{...target,facebook:'https://www.facebook.com/ads/library/?q=teste'}),/link direto/);
  await update(db,{...target,facebook:'https://www.facebook.com/ads/library/?id=123456',video:'https://site.test/video.mp4',destino:'https://site.test/oferta'});
  let entry = (await report(db,range,'','anuncio','120249527974560157')).ads[0];
  assert.equal(entry.facebook,'https://www.facebook.com/ads/library/?id=123456');
  assert.equal(entry.video,'https://site.test/video.mp4');
  assert.equal(entry.destination,'https://site.test/oferta');
  await update(db,{...target,facebook:null});
  entry = (await report(db,range,'','anuncio','120249527974560157')).ads[0];
  assert.equal(entry.facebook,null);
  assert.equal(entry.video,'https://site.test/video.mp4');
});

test('Exclui Figurinhas das telas e totais, preservando a conta compartilhada',async () => {
  await update(db,[
    {op:'criarLeva',id:'fig-test',expert:'figurinhas',conta:'101',nome:'Leva de Figurinhas',data:'2026-12-10',anuncios:[{metaId:'5555',nome:'Figura de teste',criativoId:'fig-test',status:'rodando'}]},
    {op:'vendasCriativo',criativoId:'fig-test',inicio:'2026-12-10',fim:'2026-12-10',vendas:999,faturamentoBRL:100},
    {op:'produtoOferta',tipo:'produto',codigo:'fig-teste',expert:'figurinhas',operacao:'BR'}
  ]);
  const full = await report(db,range);
  assert.equal(full.experts.some(e=>e.id==='figurinhas'),false);
  assert.equal(full.ads.some(a=>a.meta==='5555'),false);
  assert.equal(full.batches.some(b=>b.id==='fig-test'),false);
  assert.equal(full.ranking.some(c=>c.id==='fig-test'),false);
  assert.equal(full.mappings.some(m=>m.expert==='figurinhas'),false);
  assert.ok(full.accounts.some(a=>a.id==='101'));
  assert.equal(full.accounts.some(a=>a.id==='1143713478591112'),false);
  assert.ok(await db.prepare("SELECT 1 FROM anuncio WHERE meta='5555'").get());
});

test('Calcula CPA, CPC e CPM e distingue zero confirmado de vendas ausentes',async () => {
  const interval = {start:'2026-12-10',end:'2026-12-10'};
  const all = await report(db,range,'BR');
  const linked = all.performance.find(c=>c.id==='mesmo');
  assert.equal(linked?.cpa,100/7);
  assert.equal(linked?.cpc,20);
  assert.equal(linked?.cpm,1000);
  await update(db,{op:'criarLeva',id:'cpa-test',expert:'carlao',conta:'101',nome:'CPA',data:'2026-12-10',anuncios:[
    {metaId:'9901',nome:'Criativo zero',criativoId:'cpa-zero'},{metaId:'9902',nome:'Criativo sem dado',criativoId:'cpa-unknown'}
  ]});
  await update(db,[
    {op:'metricas',linhas:['9901','9902'].map(metaId=>({metaId,data:interval.start,gasto:30,moeda:'BRL',fonte:'Meta'}))},
    {op:'vendasCriativo',criativoId:'cpa-zero',inicio:interval.start,fim:interval.end,vendas:0,faturamentoBRL:0,fonte:'teste'}
  ]);
  const result = await report(db,interval);
  assert.equal(result.performance.find(c=>c.id==='cpa-zero')?.zeroConfirmed,true);
  assert.equal(result.performance.find(c=>c.id==='cpa-unknown')?.sales,null);
  assert.equal(result.performance.find(c=>c.id==='cpa-zero')?.cpa,null);
});

test('Kirvano resolve JSON cortado, sufixo do Instagram e UTM simples pelo ID da Meta',async () => {
  const first='120249527974560157', second='120254398535440247';
  const cases = [
    ['JSON-CORTADO','{"co":"C108 TAKE A|'+first+'","vid":"'+first+'","vsrc":"paid_metaads","u":"...',first],
    ['SUFIXO','agatha - BIO-3 espelho · v5 limpa|'+second+'::PAZXh0bgNhZW0BMABw...',second],
    ['SIMPLES','Anúncio revisto|'+first,first],
    ['VID','{"co":"Anúncio com nome distinto","vid":"'+second+'"',second],
    ['CO-NOME','{"co":"Segunda cópia","u":"truncado',second],
    ['ID-INVALIDO','Segunda cópia|120254398535440999',null]
  ] as const;
  for (const [id,content,expected] of cases) {
    assert.equal((await hook(order(id,content))).status,200);
    assert.equal((await db.prepare('SELECT ad FROM venda WHERE order_id=?').get(id)).ad,expected);
  }
  const bio=order('BIO-FIX', 'Anúncio principal|'+first,{utm:{utm_content:'Anúncio principal|'+first,utm_source:'bio'}});
  const other=order('SO-CAMPANHA','',{utm:{utm_campaign:'Campanha|'+first,utm_medium:second}});
  for (const payload of [bio,other]) {
    assert.equal((await hook(payload)).status,200);
    assert.equal((await db.prepare('SELECT ad FROM venda WHERE order_id=?').get(payload.sale_id)).ad,null);
  }
});

test('Reprocessamento simula sem gravar, atualiza origem e preserva vínculos manuais',async () => {
  const ad='120249527974560157', original='120254398535440247';
  const payloads=[
    order('RECUPERAR','sem match',{products:[]}),
    order('MANUAL-LIGADO','Segunda cópia'),
    order('MANUAL-RESERVADO','sem match')
  ];
  for (const value of payloads) assert.equal((await hook(value)).status,200);
  const utm=JSON.stringify({utm_content:'{"co":"criativo|'+ad+'","vid":"'+ad+'"',utm_source:'facebook'});
  await db.prepare("UPDATE venda SET utm=? WHERE order_id IN ('RECUPERAR','MANUAL-LIGADO','MANUAL-RESERVADO')").run(utm);
  await db.prepare("UPDATE venda SET manual=1 WHERE order_id IN ('MANUAL-LIGADO','MANUAL-RESERVADO')").run();
  const op={op:'reprocessarVendas',data:'2026-12-10'};
  const dry=await update(db,op,true);
  assert.equal(dry.atribuicao?.novos_vinculos,1);
  assert.equal((await db.prepare("SELECT ad FROM venda WHERE order_id='RECUPERAR'").get()).ad,null);
  const actual=await update(db,op);
  assert.equal(actual.atribuicao?.novos_vinculos,1);
  assert.equal(actual.atribuicao?.motivos.bio,1);
  assert.equal(actual.atribuicao?.motivos.id_nao_cadastrado,1);
  assert.deepEqual(await db.prepare("SELECT ad,expert,operation FROM venda WHERE order_id='RECUPERAR'").get(),
    {ad,expert:'carlao',operation:'BR'});
  assert.equal((await db.prepare("SELECT ad FROM venda WHERE order_id='MANUAL-LIGADO'").get()).ad,original);
  assert.equal((await db.prepare("SELECT ad FROM venda WHERE order_id='MANUAL-RESERVADO'").get()).ad,null);
  assert.equal((await update(db,op)).atribuicao?.novos_vinculos,0);
});

test('Pagina a lista de anúncios no servidor, com totais e exportação completos',async () => {
  const {listaAnuncios} = await import('../src/lista.ts');
  const ads = Array.from({length:90},(_,i)=>({id:String(i),name:'Criativo '+i,expert:i<85?'carlao':'agatha',day:'2026-12-10',sales:i===0?0:null,spend:2}));
  const data={ads,experts:[{id:'carlao',name:'Carlão'}],period:range};
  const query=new URLSearchParams({expert:'carlao',busca:'criatívo',ordem:'name',sentido:'asc',pagina:'3'});
  const page=listaAnuncios(data,query);
  assert.equal(page.total,85);
  assert.equal(page.page,3);
  assert.equal(page.rows.length,5);
  assert.equal(page.rows[0].id,'80');
  assert.equal(page.totals.sales,0);
  assert.equal(page.totals.spend,170);
  query.set('lista','completa');
  assert.equal(listaAnuncios(data,query).rows.length,85);
});

test('Mensagem diária usa São Paulo, agrupa cópias, exclui conta caída e corrige data sem duplicar',async () => {
  const {reprovados}=await import('../src/reprovados.ts');
  const day=(value:string,expert='')=>reprovados(db,new URLSearchParams({dia:value,expert}));
  const rows=[
    ['carlao','101','801001','Criativo repetido','repeat-1','https://drive.google.com/file/d/confirmado/view'],
    ['carlao','102','801002','Criativo repetido','repeat-2','https://drive.google.com/file/d/confirmado/view'],
    ['carlao','101','801003','Criativo sem vídeo','no-video',null],
    ['agatha','102','801004','Apontava para o Gerenciador','private-url','https://adsmanager.facebook.com/adsmanager/manage/ads'],
    ['johann','102','801005','Conta caída','ad-down',null],
    ['figurinhas','102','801006','Fora dos experts','ad-fig',null],
    ['luiza','102','801007','Fora da mensagem','ad-luiza',null]
  ] as const;
  for (const [expert,conta,metaId,nome,criativoId,video] of rows) {
    await update(db,{op:'criarLeva',id:'rej-'+metaId,expert,conta,nome,data:'2026-01-20',anuncios:[{metaId,nome,criativoId,video}]});
  }
  await update(db,{op:'statusAnuncios',anuncios:[
    {metaId:'801001',status:'reprovado',motivo:'Motivo preservado',em:'2026-01-21T12:00:00Z'},
    {metaId:'801002',status:'reprovado',motivo:'Motivo preservado',em:'2026-01-21T12:00:00Z',reprovadoEm:'2026-01-21T01:00:00Z'},
    {metaId:'801003',status:'reprovado',em:'2026-01-21T12:00:00Z',reprovadoEm:'2026-01-21T01:00:00Z'},
    {metaId:'801004',status:'reprovado',em:'2026-01-20T14:00:00Z',reprovadoEm:'2026-01-20T14:00:00Z'},
    {metaId:'801005',status:'conta caiu',em:'2026-01-20T14:00:00Z'},
    {metaId:'801006',status:'reprovado',em:'2026-01-20T14:00:00Z'},
    {metaId:'801007',status:'reprovado',em:'2026-01-20T14:00:00Z'}
  ]});
  assert.equal((await day('2026-01-21')).message,'Nenhum reprovado nesse dia.');
  for(let i=0;i<2;i++) await update(db,{op:'statusAnuncios',anuncios:[
    {metaId:'801001',status:'reprovado',reprovadoEm:'2026-01-20T22:15:00-03:00'}
  ]});
  assert.equal((await day('2026-01-21')).message,'Nenhum reprovado nesse dia.');
  const message=(await day('2026-01-20')).message;
  assert.match(message,/^\*Reprovados — 20\/01\*/);
  assert.match(message,/\*Carlão\* \(2\)/);
  assert.match(message,/\*Agatha\* \(1\)/);
  assert.equal(message.match(/Criativo repetido/g)?.length,1);
  assert.equal(message.match(/Motivo preservado/g)?.length,1);
  assert.match(message,/Criativo sem vídeo\nvídeo: sem link/);
  assert.doesNotMatch(message,/adsmanager\.facebook|Conta caída|Fora dos experts|Fora da mensagem/);
  assert.doesNotMatch((await day('2026-01-20','agatha')).message,/Carlão/);
  await assert.rejects(day('2026-02-30'),/dia válido/);
  await assert.rejects(update(db,{op:'statusAnuncios',anuncios:[
    {metaId:'801001',status:'reprovado',reprovadoEm:'2026-01-20T12:00:00'}
  ]}),/ISO com fuso/);
  const count=await db.prepare("SELECT count(*) AS n FROM status_historico WHERE ad='801001'").get();
  assert.equal(Number(count.n),1);
});
