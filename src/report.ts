import { facebookAdLink } from './ad-links.ts';
import { today, type Db } from './db.ts';

type Period = { start: string, end: string };
export function period(params: URLSearchParams): Period {
  const end = today();
  const offset = (days: number) => new Date(Date.parse(end) - 86400000 * days).toISOString().slice(0,10);
  const valid = (value: string | null): value is string => !!value && /^\d{4}-\d\d-\d\d$/.test(value) && new Date(value).toJSON()?.slice(0,10) === value;
  const start = params.get('inicio'), last = params.get('fim');
  switch (params.get('periodo')) {
    case 'ontem': return { start:offset(1),end:offset(1) };
    case '7': return { start:offset(6),end };
    case null:
    case '30': return { start:offset(29),end };
    case 'todos': return { start:'0000-01-01',end:'9999-12-31' };
    case 'custom': if (valid(start) && valid(last) && start <= last) return { start,end:last }; break;
    default: return { start:end,end };
  }
  throw new Error('Selecione um período válido');
}

const sum = (rows: any[], field: string) => rows.length && rows.every(row => row[field] != null)
  ? rows.reduce((total,row) => total + row[field],0) as number : null;
const ratio = (a: number|null,b: number|null) => a != null && b != null && b > 0 ? a / b : null;

const fxFormat = new Intl.NumberFormat('pt-BR',{maximumFractionDigits:6});
function groupBy<T>(rows: T[], key: (row: T) => string) {
  const groups = new Map<string,T[]>();
  for (const row of rows) {
    const id = key(row);
    const group = groups.get(id);
    if (group) group.push(row);
    else groups.set(id,[row]);
  }
  return groups;
}
export async function report(db: Db, p: Period, operation = '', view = '', detailId = '', expertId = '') {
  const visible = (...views: string[]) => !view || views.includes(view);
  const overview = visible('resumo','expert');
  const list = visible('anuncios','expert','copiar');
  const billing = visible('vendas');
  const detail = view === 'anuncio';
  const accountCards = visible('contas','expert');
  const batchCards = visible('levas','expert');
  const experts: any[] = await db.prepare("SELECT * FROM expert WHERE id <> 'figurinhas' ORDER BY CASE id WHEN 'carlao' THEN 1 WHEN 'agatha' THEN 2 WHEN 'xicoria' THEN 3 WHEN 'johann' THEN 4 WHEN 'luiza' THEN 5 ELSE 6 END").all();
  const accounts: any[] = await db.prepare('SELECT ac.* FROM conta ac WHERE NOT EXISTS (SELECT 1 FROM conta_expert old WHERE old.account=ac.id AND old.expert=\'figurinhas\') OR EXISTS (SELECT 1 FROM conta_expert kept WHERE kept.account=ac.id AND kept.expert<>\'figurinhas\') OR EXISTS (SELECT 1 FROM anuncio aa JOIN criativo cc ON cc.id=aa.creative WHERE aa.account=ac.id AND cc.expert<>\'figurinhas\') ORDER BY ac.name').all();
  const memberships: any[] = overview || accountCards ? await db.prepare('SELECT * FROM conta_expert WHERE expert <> \'figurinhas\'').all() : [];
  const allAds: any[] = await db.prepare(`SELECT a.*,c.expert,c.name "creativeName",c.video,c.aliases,
    CASE WHEN ac.status IN ('desativada','sem acesso') THEN 'conta caiu' ELSE a.status END effective,
    ac.name "accountName",l.name "batchName" FROM anuncio a JOIN criativo c ON c.id=a.creative JOIN conta ac ON ac.id=a.account
    LEFT JOIN leva l ON l.id=a.batch WHERE c.expert <> 'figurinhas' ORDER BY a.day DESC,a.name`).all();
  const matches = (row: any) => !operation || (row.operation || 'unknown') === operation;
  const ads = allAds.filter(matches);
  const metrics: any[] = !view || !billing ? await db.prepare('SELECT *,spend*fx brl FROM metrica_diaria WHERE day BETWEEN ? AND ?').all(p.start,p.end) : [];
  const metricsByAd = groupBy(metrics,m=>m.ad);
  const sales: any[] = !view || !billing ? await db.prepare(`SELECT v.gateway,v.ad,v.day,v.currency,v.amount,v.fx,v.expert,v.operation,CASE WHEN c.expert=v.expert THEN a.creative END creative,CASE WHEN v.status='APPROVED' THEN 1 ELSE 0 END sales,
    CASE WHEN v.status='APPROVED' THEN v.amount*v.fx ELSE 0 END revenue
    FROM venda v LEFT JOIN anuncio a ON a.id=v.ad LEFT JOIN criativo c ON c.id=a.creative WHERE v.day BETWEEN ? AND ? AND v.outside=0 AND v.expert IS DISTINCT FROM 'figurinhas' AND c.expert IS DISTINCT FROM 'figurinhas' AND (v.expert IS NOT NULL OR v.ad IS NOT NULL)`).all(p.start,p.end) : [];
  const aggregates: any[] = !view || !billing ? await db.prepare('SELECT vu.* FROM vendas_utmify vu JOIN criativo cc ON cc.id=vu.creative WHERE start_day>=? AND end_day<=? AND cc.expert<>\'figurinhas\'').all(p.start,p.end) : [];
  const creativeExperts = new Map<string,string>((aggregates.length ? await db.prepare('SELECT id,expert FROM criativo').all() : []).map(row=>[row.id,row.expert]));
  const aggregateByCreative = groupBy(aggregates,a=>a.creative);
  const aggregateByExpert = groupBy(aggregates,a=>creativeExperts.get(a.creative) || '');
  const gateway = sales.filter(s => s.expert != null).filter(sale => !(sale.creative ? aggregateByCreative.get(sale.creative) : aggregateByExpert.get(sale.expert))?.some(row =>
    (!row.operation || !sale.operation || row.operation === sale.operation)
    && sale.day >= row.start_day && sale.day <= row.end_day));
  const selectedSales = gateway.filter(matches);
  const selectedAggregates = aggregates.filter(matches);
  const batchRows: any[] = (list && view!=='copiar') || batchCards ? await db.prepare('SELECT * FROM leva WHERE expert <> \'figurinhas\' ORDER BY day DESC,name').all() : [];
  const performanceView = overview || view==='desempenho';
  const creatives: any[] = performanceView ? await db.prepare('SELECT * FROM criativo WHERE expert <> \'figurinhas\'').all() : [];
  const selectedByAd = groupBy(selectedSales.filter(s=>s.creative && s.ad),s=>s.ad);
  const selectedByCreative = groupBy(selectedSales.filter(s=>s.creative),s=>s.creative);
  const selectedAggByCreative = groupBy(selectedAggregates,s=>s.creative);
  const adsByCreative = groupBy(ads,a=>a.creative);
  const adsByBatch = groupBy(ads.filter(a=>a.batch),a=>a.batch);
  const adsByExpert = groupBy(ads,a=>a.expert);
  const adsByAccount = groupBy(allAds,a=>a.account);
  const accountsById = new Map(accounts.map(a=>[a.id,a]));
  const membersByAccount = groupBy(memberships,m=>m.account);

  function stats(group: any[], actualSales: any[], imported: any[] = []) {
    const spending = group.flatMap(ad=>metricsByAd.get(ad.id) || []);
    const sold = [...actualSales,...imported];
    const spend = sum(spending,'brl');
    const revenue = sum(sold,'revenue');
    const native = {
      BRL:{ spend:sum(spending.filter(m => m.spend != null && m.currency === 'BRL'),'spend'),revenue:sum(actualSales.filter(s => s.currency === 'BRL').map(s=>({...s,native:s.sales ? s.amount : 0})),'native') },
      USD:{ spend:sum(spending.filter(m => m.spend != null && m.currency === 'USD'),'spend'),revenue:sum(actualSales.filter(s => s.currency === 'USD').map(s=>({...s,native:s.sales ? s.amount : 0})),'native') }
    };
    const rates = [...new Set([...spending,...actualSales].filter(m => m.currency && m.currency !== 'BRL' && m.fx != null)
      .map(m => m.currency+' × '+fxFormat.format(m.fx)))];
    const salesCount = sum(sold,'sales');
    const clicks = sum(spending,'clicks');
    const impressions = sum(spending,'impressions');
    const profit = spend == null || revenue == null ? null : revenue - spend;
    return {
      sales:salesCount, revenue, spend, profit, roi:ratio(revenue,spend), native,rates,
      cpa:ratio(spend,salesCount), cpc:ratio(spend,clicks), cpm:ratio(spend == null ? null : spend*1000,impressions), clicks, impressions,
      hook:ratio(sum(spending,'views3'),sum(spending,'impressions')),
      body:ratio(sum(spending,'views75'),sum(spending,'views3')),
      ctr:ratio(sum(spending,'clicks'),sum(spending,'impressions')),
      sources:[...new Set([...spending.map(m => m.source),...sold.map(s => s.source || 'Webhook '+s.gateway)])],
      missingFx:spending.some(m => m.spend != null && m.fx == null) || sold.some(s => s.amount != null && s.fx == null)
    };
  }
  const salesFor = (group: any[]) => group.flatMap(ad=>selectedByAd.get(ad.id) || []);
  const counters = (group: any[]) => Object.fromEntries(['rodando','em análise','reprovado','conta caiu','aprovado'].map(status =>
    [status,group.length && group.every(ad => ad.effective != null) ? group.filter(ad => ad.effective === status).length : group.some(ad => ad.effective === status) ? group.filter(ad => ad.effective === status).length : null]));
  const accountStats = (group: any[]) => Object.fromEntries(['ativa','caída'].map(status => {
    const n = group.filter(a => status === 'ativa' ? a.status === 'ativa' : ['desativada','sem acesso'].includes(a.status)).length;
    return [status,n || (group.length && group.every(a => a.status != null) ? 0 : null)];
  }));
  const creativePerformance = creatives.filter(c=>!expertId || c.expert===expertId).map(c => {
    const placements = adsByCreative.get(c.id) || [];
    const actual = selectedByCreative.get(c.id) || [];
    const imported = selectedAggByCreative.get(c.id) || [];
    const values = stats(placements,actual,imported);
    const zeroConfirmed = values.sales === 0 && imported.some(row=>row.sales===0 && row.start_day===p.start && row.end_day===p.end)
      && (operation ? !imported.some(row=>!row.operation) : imported.some(row=>!row.operation));
    return {...c,...values,zeroConfirmed};
  }).filter(c => c.sales != null || c.spend != null || c.impressions != null || c.missingFx);
  const ranking = creativePerformance.filter(c => c.sales > 0).sort((a,b) => b.sales-a.sales);
  const performance = creativePerformance.map(({id,name,expert,video,sales,spend,revenue,roi,cpa,cpc,cpm,clicks,impressions,sources,zeroConfirmed}) =>
    ({id,name,expert,video,sales,spend,revenue,roi,cpa,cpc,cpm,clicks,impressions,sources,zeroConfirmed}));
  const unmatched = billing ? await db.prepare(`SELECT v.gateway,v.business,v.order_id,v.charge,v.product,v.amount,v.currency,v.status,v.day,v.utm,
    v.operation,v.expert,v.product_keys,v.ad,v.outside,a.name "adName", (v.ad IS NOT NULL AND (c.expert IS DISTINCT FROM v.expert OR a.operation IS DISTINCT FROM v.operation)) conflict
    FROM venda v LEFT JOIN anuncio a ON a.id=v.ad LEFT JOIN criativo c ON c.id=a.creative
    WHERE (v.day BETWEEN ? AND ? OR v.day IS NULL)
      AND v.expert IS DISTINCT FROM 'figurinhas' AND c.expert IS DISTINCT FROM 'figurinhas' AND
      (v.ad IS NULL OR v.operation IS NULL OR v.outside=1 OR c.expert IS DISTINCT FROM v.expert OR a.operation IS DISTINCT FROM v.operation)
    ORDER BY v.event_at DESC`).all(p.start,p.end) : [];
  const totals = {...stats(ads,selectedSales,selectedAggregates),counts:counters(ads),accounts:accountStats(accounts.filter(a => !operation || ads.some(ad => ad.account === a.id)))};
  const pastSellers = new Set((overview ? await db.prepare("SELECT DISTINCT ad FROM venda WHERE status='APPROVED' AND outside=0").all() : []).map(row => row.ad));
  const soldCreatives = new Set((overview ? await db.prepare('SELECT DISTINCT creative FROM vendas_utmify WHERE sales>0').all() : []).map(row=>row.creative));
  return {
    experts:experts.map(e => {
      if (!overview) return e;
      const group = adsByExpert.get(e.id) || [];
      const owned = accounts.filter(a => memberships.some(m => m.account === a.id && m.expert === e.id) && (!operation || group.some(ad => ad.account === a.id)));
      return {...e,...stats(group,selectedSales.filter(s => s.expert === e.id),selectedAggregates.filter(s => creativeExperts.get(s.creative) === e.id)),
        counts:counters(group),accounts:accountStats(owned)};
    }),
    accounts:visible('anuncios','contas','expert','levas','resumo') ? accounts.filter(a => !operation || adsByAccount.get(a.id)?.some(matches)).map(a => {
      const group = (adsByAccount.get(a.id) || []).filter(matches);
      if (!accountCards) return {id:a.id,name:a.name,status:a.status,members:membersByAccount.get(a.id) || []};
      return {...a,...stats(group,salesFor(group)),members:membersByAccount.get(a.id) || [],
        operations:[...new Set((adsByAccount.get(a.id) || []).map(ad=>ad.operation).filter(Boolean))],
        running:group.filter(ad => ad.effective === 'rodando').map(ad => ({id:ad.id,name:ad.name}))};
    }) : [],
    ads:detail ? ads.filter(ad=>ad.id===detailId).map(ad=>({...ad,facebook:facebookAdLink(ad.facebook_link || ad.link),...stats([ad],salesFor([ad]))}))
      : list ? ads.filter(ad=>!expertId || ad.expert===expertId).map(ad=>{
        if (!view) return {...ad,facebook:facebookAdLink(ad.facebook_link || ad.link),...stats([ad],salesFor([ad]))};
        const {id,meta,name,expert,account,batch,day,campaign,creativeName,aliases,accountName,batchName,operation:op,effective,reason,video,link} = ad;
        const {sales,spend,revenue,roi,hook,body,ctr,cpa,cpc,cpm,clicks,impressions} = stats([ad],salesFor([ad]));
        return {id,meta,name,expert,account,batch,day,campaign,creativeName,aliases,accountName,batchName,operation:op,effective,reason,video,facebook:facebookAdLink(ad.facebook_link || link),destination:ad.destination,sales,spend,revenue,roi,hook,body,ctr,cpa,cpc,cpm,clicks,impressions};
      }) : [],
    batches:batchRows.filter(b => !operation || adsByBatch.has(b.id)).map(b => {
      if (!batchCards) return {id:b.id,name:b.name};
      const group = adsByBatch.get(b.id) || [];
      return {...b, accountStatus:accountsById.get(b.account)?.status, known: group.length, counts:counters(group),...stats(group,salesFor(group))};
    }),
    ranking:overview ? (view ? ranking.slice(0,5) : ranking) : [], performance:visible('desempenho') ? performance : [], unmatched:unmatched.filter(matches), totals, period:p,operation,
    mappings:billing ? await db.prepare('SELECT * FROM produto_oferta WHERE expert <> \'figurinhas\' ORDER BY kind,code').all() : [],
    allAds:!view && unmatched.length ? allAds.map(a=>({id:a.id,name:a.name,accountName:a.accountName,operation:a.operation})) : [],
    operationTotals:overview ? ['BR','Dólar','unknown'].map(op => ({op,...stats(
      allAds.filter(a => (a.operation || 'unknown') === op),
      gateway.filter(s => (s.operation || 'unknown') === op),
      aggregates.filter(s => (s.operation || 'unknown') === op))})) : [],
    expertOperations:overview ? experts.filter(e=>!expertId || e.id===expertId).flatMap(e=>['BR','Dólar','unknown'].map(op => {
      const group = allAds.filter(a => a.expert === e.id && (a.operation || 'unknown') === op);
      return {expert:e.id,op,...stats(group,gateway.filter(s => s.expert === e.id && (s.operation || 'unknown') === op),
        aggregates.filter(s => creativeExperts.get(s.creative) === e.id && (s.operation || 'unknown') === op))};
    })) : [],
    rejectedSellers:overview ? ads.filter(ad => ad.effective === 'reprovado' && ((ranking.some(c => c.id === ad.creative) || soldCreatives.has(ad.creative)) || pastSellers.has(ad.id))).map(ad => ({id:ad.id,name:ad.name,expert:ad.expert})) : [],
    updated:(await db.prepare("SELECT value FROM metadata WHERE key='updated'").get())?.value
  };
}
