import { classifyOrder } from './operations.ts';
import { findAd, touch, transaction, type Db } from './db.ts';

const events: Record<string,string> = {
  SALE_APPROVED:'APPROVED', SUBSCRIPTION_RENEWED:'APPROVED',
  SALE_REFUNDED:'REFUNDED', SALE_CHARGEBACK:'CHARGEBACK', SALE_MED:'MED'
};
const terminal = new Set(['REFUNDED','CHARGEBACK','MED']);
const dateTime = (value: unknown) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value) ? value : null;

export async function kirvano(db: Db, data: any, business = 'kirvano') {
  const event = Object.hasOwn(events,data?.event) ? events[data.event] : null;
  if (!event) return { ignored: true };
  const order = data.sale_id;
  const at = dateTime(data.created_at);
  const charge = data.plan?.charge_number ?? 1;
  if (typeof order !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(order) || !at || !Number.isSafeInteger(charge) || charge < 1) throw new Error('Identificação da venda inválida');
  const currency = typeof data.currency === 'string' && /^[A-Z]{3}$/.test(data.currency) ? data.currency : null;
  const price = typeof data.total_price === 'string' ? data.total_price.trim().match(/^(?:[^\d\s]+\s*)?([\d.,]+)$/)?.[1] : undefined;
  const validPrice = price && /^(?:\d+|\d{1,3}(?:\.\d{3})+),\d{2}$|^(?:\d+|\d{1,3}(?:,\d{3})+)\.\d{2}$|^\d+$/.test(price);
  const parsed = validPrice ? Number(price.lastIndexOf(',') > price.lastIndexOf('.')
    ? price.replaceAll('.','').replace(',','.') : price.replaceAll(',','')) : NaN;
  const amount = Number.isFinite(parsed) ? parsed : null;
  const products: any[] = Array.isArray(data.products) ? data.products : [];
  const primary = products.filter(item => item?.is_order_bump !== true);
  const productKeys = primary.flatMap(item => [['produto',item?.id],['oferta',item?.offer_id]]
    .filter(([,key]) => typeof key === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(key))
    .map(([kind,key]) => kind+':'+key));
  for (const item of primary) {
    if (typeof item?.name === 'string') productKeys.push('nome:'+(currency || '')+'|'+item.name.slice(0,250).trim());
  }
  const product = Array.isArray(data.products) ? data.products.map((item: any) => item?.name).filter((name: unknown) => typeof name === 'string').join(', ').slice(0,1000) || null : null;
  const utm = Object.fromEntries(['src','utm_source','utm_medium','utm_campaign','utm_term','utm_content'].flatMap(key => {
    const value = data.utm?.[key];
    return typeof value === 'string' && value ? [[key,value.slice(0,512)]] : [];
  }));
  const status = event === 'APPROVED' && terminal.has(data.status) ? data.status : event;
  const day = (dateTime(data.payment?.finished_at) || (event === 'APPROVED' ? at : null))?.slice(0,10) ?? null;
  return transaction(db, async db => {
    const old: any = await db.prepare("SELECT * FROM venda WHERE gateway='kirvano' AND order_id=? AND charge=?").get(order,charge);
    const savedUtm = {...utm,...JSON.parse(old?.utm || '{}')};
    const ad = old?.ad || (old?.manual ? null : await findAd(db,savedUtm.utm_content,savedUtm.utm_campaign,savedUtm.utm_source));
    const accept = !old || (at >= old.event_at && (status !== 'APPROVED' || !terminal.has(old.status)));
    const keys = [...new Set<string>([...JSON.parse(old?.product_keys || '[]'),...productKeys])];
    const saleDay = old?.day ?? day, saleCurrency = old?.currency ?? currency;
    const conversion = saleCurrency === 'BRL' ? 1 : (await db.prepare('SELECT fx FROM cotacao WHERE day=? AND currency=?').get(saleDay,saleCurrency))?.fx ?? null;
    const classification = await classifyOrder(db,saleCurrency,keys,ad);
    const row = {
      ad, product: old?.product ?? product, amount: old?.amount ?? amount, currency: old?.currency ?? currency,
      fx: old?.fx ?? conversion, day: saleDay, at: accept ? at : old.event_at, status: accept ? status : old.status,
      utm: JSON.stringify(savedUtm)
    };
    const write = await db.prepare(`INSERT INTO venda(gateway,order_id,charge,ad,product,amount,currency,fx,status,day,event_at,utm,product_keys,expert,operation,outside,business)
      VALUES('kirvano',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(gateway,order_id,charge) DO UPDATE SET
      ad=excluded.ad, product=excluded.product, amount=excluded.amount, currency=excluded.currency, fx=excluded.fx,
      day=excluded.day,status=excluded.status,event_at=excluded.event_at,utm=excluded.utm,product_keys=excluded.product_keys,expert=excluded.expert,operation=excluded.operation,outside=excluded.outside
      WHERE (venda.ad,venda.product,venda.amount,venda.currency,venda.fx,venda.day,venda.status,venda.event_at,venda.utm,venda.product_keys,venda.expert,venda.operation,venda.outside)
      IS DISTINCT FROM (excluded.ad,excluded.product,excluded.amount,excluded.currency,excluded.fx,excluded.day,excluded.status,excluded.event_at,excluded.utm,excluded.product_keys,excluded.expert,excluded.operation,excluded.outside)`)
      .run(order,charge,row.ad,row.product,row.amount,row.currency,row.fx,row.status,row.day,row.at,row.utm,JSON.stringify(keys),classification.expert,classification.operation,classification.outside,old?.business ?? business);
    if (write.changes) await touch(db);
    return { linked: Boolean(ad), status: row.status };
  });
}
