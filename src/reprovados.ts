import { today, type Db } from './db.ts';

const experts = [
  {id:'carlao',name:'Carlão'},
  {id:'agatha',name:'Agatha'},
  {id:'xicoria',name:'Xicória'},
  {id:'johann',name:'Johann'}
];

function creativeUrl(value: string|null) {
  if (!value || !URL.canParse(value.trim())) return null;
  const url = new URL(value.trim());
  if (!['http:','https:'].includes(url.protocol) || url.username || url.password) return null;
  if ((url.hostname==='facebook.com' || url.hostname.endsWith('.facebook.com')) &&
      (url.hostname.startsWith('adsmanager.') || /\/(?:adsmanager|ads\/manager|latest\/ads)(?:\/|$)/i.test(url.pathname))) return null;
  return value.trim();
}

export async function reprovados(db: Db, params: URLSearchParams) {
  const day = params.get('dia') || today();
  const expert = params.get('expert') || '';
  if (!/^\d{4}-\d\d-\d\d$/.test(day) || new Date(day).toJSON()?.slice(0,10)!==day) throw new Error('Escolha um dia válido.');
  if (expert && !experts.some(e=>e.id===expert)) throw new Error('Expert inválido.');
  const rows = await db.prepare(`SELECT a.name,c.expert,c.video,h.reason
    FROM status_historico h JOIN anuncio a ON a.id=h.ad JOIN criativo c ON c.id=a.creative
    WHERE h.status='reprovado' AND c.expert IN ('carlao','agatha','xicoria','johann')
      AND (?::text='' OR c.expert=?)
      AND h.reprovado_em >= (?::date::timestamp AT TIME ZONE 'America/Sao_Paulo')
      AND h.reprovado_em < ((?::date+1)::timestamp AT TIME ZONE 'America/Sao_Paulo')
    ORDER BY a.name,h.at,h.seq`).all(expert,expert,day,day);

  const grouped = new Map<string,Map<string,{name:string,video:string|null,reasons:Set<string>}>>();
  for (const row of rows) {
    const video = creativeUrl(row.video);
    const name = row.name.trim().normalize('NFC');
    const entries = grouped.get(row.expert) || new Map();
    grouped.set(row.expert,entries);
    const key = JSON.stringify([name,video]);
    const item = entries.get(key) || {name,video,reasons:new Set<string>()};
    if (row.reason?.trim()) item.reasons.add(row.reason.trim());
    entries.set(key,item);
  }

  const lines = experts.flatMap(e=>{
    const items=grouped.get(e.id);
    if (!items?.size) return [];
    return [`*${e.name}* (${items.size})\n`+[...items.values()].map(({name,reasons,video})=>
      `• ${name}\n${reasons.size ? 'Motivo: '+[...reasons].join(' / ')+'\n' : ''}vídeo: ${video ?? 'sem link'}`).join('\n\n')];
  });
  return {day,expert,expertOptions:experts, message:lines.length
    ? `*Reprovados — ${day.slice(8)}/${day.slice(5,7)}*\n\n`+lines.join('\n\n')
    : 'Nenhum reprovado nesse dia.'};
}
