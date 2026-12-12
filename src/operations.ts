import { normalize, type Db } from './db.ts';
export const operations = ['BR','Dólar'];
export function adOperation(name: string, campaign = '', link = '') {
  return /\/usd(?:[/?#]|$)/i.test(link) || /\b(?:dolar|mundo)\b/.test(normalize(name+' '+campaign)) ? 'Dólar' : 'BR';
}
export function classifySale(currency: string|null, keys: string[], mappings: any[], ad: any) {
  const offers = mappings.filter(m => m.kind === 'oferta' && keys.includes('oferta:'+m.code));
  const products = mappings.filter(m => m.kind === 'produto' && keys.includes('produto:'+m.code));
  const names = keys.filter(key => key.startsWith('nome:')).map(key => normalize(key.slice(5)));
  const byName = mappings.filter(m => m.kind === 'nome' && names.includes(normalize(m.code)));
  const options = offers.length ? offers : products.length ? products : byName;
  const expected = currency === 'BRL' ? 'BR' : currency === 'USD' ? 'Dólar' : null;
  if (options.length) {
    const [first] = options;
    if (options.some(m => m.expert !== first.expert || m.operation !== first.operation)) return {expert:null,operation:null,outside:0};
    return {expert:first.expert,operation:expected === first.operation ? first.operation : null,outside:0};
  }
  const productNames = names.map(name=>name.slice(name.indexOf('|')+1));
  const outside = productNames.some(name=>/^(botfai|orienta|cinta natural|modo\b)/.test(name) || /\bteams?\b/.test(name) && !/^xicoria team\b/.test(name));
  const telemedicine = productNames.some(name=>/^telemedicina\b/.test(name));
  if (outside) return {expert:null,operation:null,outside:1};
  if (telemedicine) return {expert:null,operation:null,outside:0};
  if (ad) return {expert:ad.expert,operation:ad.operation === expected ? expected : null,outside:0};
  return {expert:null,operation:null,outside:0};
}
export async function classifyOrder(db: Db, currency: string|null, keys: string[], ad: string|null) {
  const mappings = await db.prepare('SELECT * FROM produto_oferta').all();
  const matched = ad ? await db.prepare('SELECT c.expert,a.operation FROM anuncio a JOIN criativo c ON c.id=a.creative WHERE a.id=?').get(ad) : null;
  return classifySale(currency,keys,mappings,matched);
}
