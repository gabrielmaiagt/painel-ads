import { facebookAdLink } from './ad-links.ts';
import { classifySale, adOperation, operations } from './operations.ts';
import { accountStatuses, findAd, matchAd, now, today, recordStatus, statuses, touch, transaction, type Db } from './db.ts';

function check(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}
const string = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0 && value.length <= 2000;
const day = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) && new Date(value).toJSON()?.slice(0,10) === value;
const nonnegative = (value: any) => typeof value === 'number' && Number.isFinite(value) && value >= 0;
function url(value: any) {
  if (value == null) return null;
  check(string(value) && /^https?:\/\//i.test(value) && URL.canParse(value),'Link inválido');
  return value;
}
async function adId(db: Db, meta: any) {
  check(typeof meta === 'string','Informe metaId como texto');
  const ad = await db.prepare('SELECT id FROM anuncio WHERE meta=?').get(meta);
  check(ad,'Anúncio não encontrado');
  return ad.id;
}

async function reprocessSales(db: Db, reportDay: string) {
  const mappings = await db.prepare('SELECT * FROM produto_oferta').all();
  const ads = new Map((await db.prepare('SELECT a.id,a.operation,c.expert FROM anuncio a JOIN criativo c ON c.id=a.creative').all()).map(a=>[a.id,a]));
  const result = { data:reportDay, reprocessadas:0, novos_vinculos:0, com_anuncio:0, sem_anuncio:0, motivos:{} as Record<string,number> };
  for (const sale of await db.prepare("SELECT * FROM venda WHERE gateway='kirvano' AND ad IS NULL AND manual=0").all()) {
    const utm = JSON.parse(sale.utm);
    const {id} = await matchAd(db,utm.utm_content,utm.utm_campaign,utm.utm_source);
    const classification = classifySale(sale.currency,JSON.parse(sale.product_keys || '[]'),mappings,ads.get(id));
    if (id || classification.expert!==sale.expert || classification.operation!==sale.operation || classification.outside!==sale.outside) {
      await db.prepare('UPDATE venda SET ad=?,expert=?,operation=?,outside=? WHERE gateway=? AND order_id=? AND charge=? AND ad IS NULL AND manual=0')
        .run(id,classification.expert,classification.operation,classification.outside,sale.gateway,sale.order_id,sale.charge);
    }
    result.reprocessadas++;
    if (id) result.novos_vinculos++;
  }
  const daily = await db.prepare("SELECT ad,manual,utm FROM venda WHERE gateway='kirvano' AND COALESCE(day,LEFT(event_at,10))=?").all(reportDay);
  for (const sale of daily) {
    if (sale.ad) { result.com_anuncio++; continue; }
    result.sem_anuncio++;
    const utm = JSON.parse(sale.utm);
    const reason = sale.manual ? 'manual' : (await matchAd(db,utm.utm_content,utm.utm_campaign,utm.utm_source)).reason;
    result.motivos[reason] = (result.motivos[reason] || 0)+1;
  }
  return result;
}

export async function update(db: Db, payload: any, dry = false) {
  const items = Array.isArray(payload) ? payload : [payload];
  check(items.length > 0 && items.length <= 3000,'Informe de 1 a 3000 operações');
  return transaction(db, async db => {
    const changedAds = new Set<string>();
    let reportDay: string | undefined;
    for (const item of items) {
      check(item && typeof item === 'object','Operação inválida');
      switch (item.op) {
        case 'reprocessarVendas':
          check(item.data == null || day(item.data),'Informe uma data válida para a conferência');
          reportDay = item.data ?? today();
          break;
        case 'criarLeva': {
          const { id, expert, conta, nome, data, origem, anuncios } = item;
          check(string(id) && string(expert) && string(conta) && string(nome) && day(data) && Array.isArray(anuncios),'Leva incompleta');
          const batch = await db.prepare('SELECT expert,account FROM leva WHERE id=?').get(id);
          check(!batch || (batch.expert === expert && batch.account === conta),'A leva pertence a outra conta ou expert');
          await db.prepare('INSERT INTO conta_expert(account,expert) VALUES (?,?) ON CONFLICT DO NOTHING').run(conta,expert);
          await db.prepare(`INSERT INTO leva(id,expert,account,name,day,origin) VALUES (?,?,?,?,?,?)
            ON CONFLICT(id) DO UPDATE SET name=excluded.name,day=excluded.day,origin=COALESCE(excluded.origin,leva.origin)`).run(id,expert,conta,nome,data,url(origem));
          for (const ad of anuncios) {
            check(typeof ad?.metaId === 'string' && /^\d+$/.test(ad.metaId) && string(ad.nome) && string(ad.criativoId),'Anúncio incompleto');
            check(ad.status == null || statuses.includes(ad.status),'Status inválido');
            check(ad.apelidos == null || (Array.isArray(ad.apelidos) && ad.apelidos.every(string)),'Apelidos inválidos');
            const creative = await db.prepare('SELECT expert FROM criativo WHERE id=?').get(ad.criativoId);
            check(!creative || creative.expert === expert,'Criativo pertence a outro expert');
            await db.prepare(`INSERT INTO criativo VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
              video=COALESCE(excluded.video,criativo.video),aliases=COALESCE(?,criativo.aliases)`)
              .run(ad.criativoId,expert,ad.criativoNome || ad.nome,url(ad.video),JSON.stringify(ad.apelidos ?? []),ad.apelidos ? JSON.stringify(ad.apelidos) : null);
            const previous = await db.prepare('SELECT id,account FROM anuncio WHERE meta=?').get(ad.metaId);
            const local = ad.importadoId ? await db.prepare('SELECT id,meta,account FROM anuncio WHERE id=?').get(ad.importadoId) : null;
            check(!ad.importadoId || (local && local.account === conta && (!local.meta || local.meta === ad.metaId) && (!previous || previous.id === local.id)),'Vínculo com anúncio importado inválido');
            check(!previous || previous.account === conta,'ID Meta pertence a outra conta');
            check(ad.operacao == null || operations.includes(ad.operacao),'Operação inválida');
            const facebook = facebookAdLink(ad.facebook || ad.link);
            check(ad.facebook == null || facebook,'Informe o link público do anúncio ou post do Facebook');
            const destination = url(ad.destino ?? (facebook ? null : ad.link));
            const inferred = adOperation(ad.nome,ad.campanha,destination || '');
            const operation = ad.operacao || (inferred === 'Dólar' ? inferred : null);
            const key = previous?.id || local?.id || ad.metaId;
            await db.prepare(`INSERT INTO anuncio(id,meta,name,creative,account,batch,campaign,day,link,source,operation,campaign_operation) VALUES (?,?,?,?,?,?,?,?,?,'API',COALESCE(?::text,'BR'),COALESCE(?::text,'BR'))
              ON CONFLICT(id) DO UPDATE SET meta=excluded.meta,name=excluded.name,creative=excluded.creative,batch=excluded.batch,
              campaign=COALESCE(excluded.campaign,anuncio.campaign),day=excluded.day,link=COALESCE(excluded.link,anuncio.link),source='API',operation=COALESCE(?::text,anuncio.operation,'BR'),campaign_operation=COALESCE(?::text,anuncio.campaign_operation,'BR')`)
              .run(key,ad.metaId,ad.nome,ad.criativoId,conta,id,ad.campanha ?? null,data,url(ad.link),operation,operation,operation,operation);
            if (facebook || destination) await db.prepare(`UPDATE anuncio SET facebook_link=COALESCE(?,facebook_link),
              destination=COALESCE(?,destination) WHERE id=?`).run(facebook,destination,key);
            changedAds.add(String(key));
            if (ad.status && !previous) await recordStatus(db,String(key),ad.status,ad.motivo);
          }
          break;
        }
        case 'statusAnuncios':
          check(Array.isArray(item.anuncios) && item.anuncios.length,'Informe os anúncios');
          for (const ad of item.anuncios) {
            check(statuses.includes(ad?.status) && (ad.motivo == null || typeof ad.motivo === 'string'),'Status inválido');
            const at = ad.em == null ? now() : new Date(ad.em).toISOString();
            const date = ad.reprovadoEm;
            if (date != null) {
              check(ad.status==='reprovado' && typeof date==='string'
                && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(date)
                && day(date.slice(0,10)) && !Number.isNaN(Date.parse(date)),
              'reprovadoEm deve ser uma data/hora ISO com fuso para status reprovado');
            }
            await recordStatus(db,String(await adId(db,ad.metaId)),ad.status,ad.motivo ?? undefined,at,date == null ? undefined : new Date(date).toISOString());
          }
          break;
        case 'statusConta': {
          check(accountStatuses.includes(item.status) && (item.data == null || day(item.data)),'Status ou data da conta inválidos');
          const result = await db.prepare(`UPDATE conta SET status=?, fallen=CASE WHEN ?::text='ativa' THEN NULL ELSE COALESCE(?,fallen,?) END,
            reason=CASE WHEN ?::text='ativa' THEN NULL ELSE COALESCE(?,reason) END WHERE id=?`)
            .run(item.status,item.status,item.data ?? null,today(),item.status,item.motivo ?? null,item.conta);
          check(result.changes,'Conta não encontrada');
          break;
        }
        case 'metricas': {
          check(Array.isArray(item.linhas) && item.linhas.length,'Informe as métricas');
          for (const m of item.linhas) {
            check(day(m.data) && string(m.fonte),'Data ou fonte inválida');
            check(m.gasto == null || (nonnegative(m.gasto) && typeof m.moeda === 'string' && /^[A-Z]{3}$/.test(m.moeda)),'Informe o gasto e a moeda');
            check(m.cotacao == null || (nonnegative(m.cotacao) && m.cotacao > 0 && (m.moeda !== 'BRL' || m.cotacao === 1)),'Cotação inválida');
            check([m.impressoes,m.views3,m.views75,m.cliques].every(value => value == null || (Number.isSafeInteger(value) && value >= 0)),'Contagem inválida');
            await db.prepare(`INSERT INTO metrica_diaria VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(ad,day) DO UPDATE SET
              spend=excluded.spend,currency=excluded.currency,fx=excluded.fx,impressions=excluded.impressions,
              views3=excluded.views3,views75=excluded.views75,clicks=excluded.clicks,source=excluded.source`)
              .run(await adId(db,m.metaId),m.data,m.gasto ?? null,m.moeda ?? null,m.moeda === 'BRL' ? 1 : m.cotacao ?? null,m.impressoes ?? null,m.views3 ?? null,m.views75 ?? null,m.cliques ?? null,m.fonte);
          }
          break;
        }
        case 'vendasCriativo':
          check(day(item.inicio) && day(item.fim) && item.inicio <= item.fim && Number.isSafeInteger(item.vendas) && item.vendas >= 0 && (item.faturamentoBRL == null || nonnegative(item.faturamentoBRL)),'Totais ou período inválidos');
          check(item.operacao == null || operations.includes(item.operacao),'Operação inválida');
          check(!await db.prepare(`SELECT 1 FROM vendas_utmify WHERE creative=? AND start_day<=? AND end_day>=?
            AND (operation=? OR operation='' OR ?::text='') AND (start_day<>? OR end_day<>? OR operation<>?)`)
            .get(item.criativoId,item.fim,item.inicio,item.operacao || '',item.operacao || '',item.inicio,item.fim,item.operacao || ''),'Já existe um período UTMify sobreposto para o criativo');
          await db.prepare(`INSERT INTO vendas_utmify(creative,start_day,end_day,sales,revenue,source,operation) VALUES (?,?,?,?,?,?,?)
            ON CONFLICT(creative,start_day,end_day,operation) DO UPDATE SET sales=excluded.sales,revenue=excluded.revenue,source=excluded.source`)
            .run(item.criativoId,item.inicio,item.fim,item.vendas,item.faturamentoBRL ?? null,string(item.fonte) ? 'UTMify · '+item.fonte : 'UTMify',item.operacao || '');
          break;
        case 'produtoOferta':
          check(['produto','oferta','nome'].includes(item.tipo) && string(item.codigo),'Informe tipo e código da Kirvano');
          if (item.remover === true) {
            await db.prepare('DELETE FROM produto_oferta WHERE kind=? AND code=?').run(item.tipo,item.codigo.trim());
          } else {
            check(string(item.expert) && operations.includes(item.operacao),'Informe o expert e a operação');
            await db.prepare(`INSERT INTO produto_oferta VALUES (?,?,?,?) ON CONFLICT(kind,code) DO UPDATE SET
              expert=excluded.expert,operation=excluded.operation`).run(item.tipo,item.codigo.trim(),item.expert,item.operacao);
          }
          break;
        case 'cotacao':
          check(day(item.data) && typeof item.moeda === 'string' && /^[A-Z]{3}$/.test(item.moeda) && item.moeda !== 'BRL'
            && nonnegative(item.cotacao) && item.cotacao > 0 && string(item.fonte),'Informe data, moeda estrangeira, cotação e fonte');
          await db.prepare(`INSERT INTO cotacao VALUES (?,?,?,?) ON CONFLICT(day,currency) DO UPDATE SET fx=excluded.fx,source=excluded.source`)
            .run(item.data,item.moeda,item.cotacao,item.fonte);
          await db.prepare('UPDATE venda SET fx=? WHERE day=? AND currency=?').run(item.cotacao,item.data,item.moeda);
          break;
        case 'linksAnuncio': {
          const key = item.importadoId ?? await adId(db,item.metaId);
          const ad = await db.prepare('SELECT id,creative,link FROM anuncio WHERE id=?').get(key);
          check(ad,'Anúncio não encontrado');
          const facebook = facebookAdLink(item.facebook);
          check(item.facebook == null || facebook,'Use o link direto do anúncio na Biblioteca da Meta ou de um post público do Facebook');
          const fields = [
            ['facebook_link',facebook,item.facebook !== undefined],
            ['destination',item.destino === undefined ? null : url(item.destino),item.destino !== undefined]
          ] as const;
          for (const [column,value,present] of fields) {
            if (present) await db.prepare(`UPDATE anuncio SET ${column}=? WHERE id=?${item.somenteAusentes ? ' AND '+column+' IS NULL' : ''}`).run(value,ad.id);
          }
          if (item.facebook !== undefined && facebookAdLink(ad.link)) await db.prepare('UPDATE anuncio SET link=NULL WHERE id=?').run(ad.id);
          if (item.video !== undefined) await db.prepare('UPDATE criativo SET video=? WHERE id=?').run(url(item.video),ad.creative);
          break;
        }
        case 'linkVideo':
          check(await db.prepare('SELECT id FROM criativo WHERE id=?').get(item.criativoId),'Criativo não encontrado');
          await db.prepare('UPDATE criativo SET video=? WHERE id=?'+(item.somenteAusentes ? ' AND video IS NULL' : '')).run(url(item.video),item.criativoId);
          break;
        default:
          throw new Error('Operação desconhecida');
      }
    }
    const reclassify = items.some(row => row.op === 'produtoOferta');
    if (changedAds.size || reclassify) {
      const mappings = await db.prepare('SELECT * FROM produto_oferta').all();
      const ads = new Map((await db.prepare('SELECT a.id,a.operation,c.expert FROM anuncio a JOIN criativo c ON c.id=a.creative').all()).map(a=>[a.id,a]));
      for (const sale of await db.prepare('SELECT * FROM venda').all()) {
        if (!reclassify && sale.ad && !changedAds.has(sale.ad)) continue;
        const utm = JSON.parse(sale.utm);
        const ad = sale.ad || (changedAds.size && !sale.manual ? await findAd(db,utm.utm_content,utm.utm_campaign,utm.utm_source) : null);
        const classification = classifySale(sale.currency,JSON.parse(sale.product_keys || '[]'),mappings,ads.get(ad));
        if (ad === sale.ad && classification.expert === sale.expert && classification.operation === sale.operation && classification.outside === sale.outside) continue;
        await db.prepare('UPDATE venda SET ad=?,expert=?,operation=?,outside=? WHERE gateway=? AND order_id=? AND charge=?')
          .run(ad,classification.expert,classification.operation,classification.outside,sale.gateway,sale.order_id,sale.charge);
      }
    }
    const atribuicao = reportDay ? await reprocessSales(db,reportDay) : undefined;
    await touch(db);
    return { operacoes: items.length, gravado: !dry, ...(atribuicao ? {atribuicao} : {}) };
  },dry);
}
