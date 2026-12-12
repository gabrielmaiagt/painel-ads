import { normalize } from './db.ts';

const sortKeys = new Set(['name','expert','account','batch','operation','day','effective','reason','sales','cpa','spend','revenue','roi','hook','body','ctr','cpc','cpm','clicks','impressions']);
const collator = new Intl.Collator('pt-BR',{numeric:true});
const pageSize = 40;

export function listaAnuncios(data: {ads:any[],experts:any[],period:{start:string,end:string}}, params: URLSearchParams) {
  const {ads,experts,period} = data;
  const term = normalize((params.get('busca') || '').slice(0,200));
  const fields = [['expert','expert'],['conta','account'],['leva','batch'],['status','effective']] as const;
  const active = fields.filter(([param])=>params.get(param));
  const selected = ads.filter(ad=>
    (!ad.day || ad.day>=period.start && ad.day<=period.end)
    && active.every(([param,key])=>ad[key]===params.get(param))
    && (!term || [ad.name,ad.meta,ad.campaign,ad.creativeName,ad.aliases].some(value=>value && normalize(value).includes(term))));
  const requested = params.get('ordem') || 'day';
  const key = sortKeys.has(requested) ? requested : 'day';
  const direction = params.get('sentido')==='asc' ? 1 : -1;
  const expertNames = new Map(experts.map(e=>[e.id,e.name]));
  const val = (ad:any) => key==='expert' ? expertNames.get(ad.expert) : key==='account' ? ad.accountName : key==='batch' ? ad.batchName : ad[key];
  selected.sort((a,b)=>{
    const x=val(a),y=val(b);
    if (x==null || y==null) return Number(x==null)-Number(y==null);
    return direction*(typeof x==='number' ? x-y : collator.compare(String(x),String(y)));
  });
  const totals = {sales:null,revenue:null,spend:null} as Record<'sales'|'revenue'|'spend',number|null>;
  for (const ad of selected) for (const field of ['sales','revenue','spend'] as const) {
    if (ad[field]!=null) totals[field]=(totals[field] ?? 0)+ad[field];
  }
  const pages = Math.max(1,Math.ceil(selected.length/pageSize));
  const page = Math.max(1,Math.min(Number.parseInt(params.get('pagina') || '1',10) || 1,pages));
  const start = (page-1)*pageSize;
  return {rows:params.get('lista')==='completa' ? selected : selected.slice(start,start+pageSize),
    page,pages,start,total:selected.length,totals};
}
