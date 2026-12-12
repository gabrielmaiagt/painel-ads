import pg from 'pg';

export const statuses = ['em análise','rodando','pausado','reprovado','conta caiu','programado','aprovado'];
export const accountStatuses = ['ativa','desativada','sem acesso'];

type Result = { rows: any[], rowCount?: number|null, affectedRows?: number };
export interface Queryable {
  query(sql: string, params?: any[]): Promise<Result>;
  exec?(sql: string): Promise<unknown>;
}
export class Db {
  readonly connection: Queryable;
  readonly pool?: pg.Pool;
  constructor(connection: Queryable, pool?: pg.Pool) {
    this.connection = connection;
    this.pool = pool;
  }
  prepare(sql: string) {
    let index = 0;
    const query = sql.replace(/\?/g, () => '$'+(++index));
    return {
      all: async (...params: any[]) => (await this.connection.query(query,params)).rows,
      get: async (...params: any[]) => (await this.connection.query(query,params)).rows[0],
      run: async (...params: any[]) => {
        const result = await this.connection.query(query,params);
        return { changes:result.affectedRows ?? result.rowCount ?? 0 };
      }
    };
  }
  async exec(sql: string) {
    if (this.connection.exec) await this.connection.exec(sql);
    else await this.connection.query(sql);
  }
}
let hosted: Db | undefined;
export function hostedDb() {
  if (!hosted) {
    const connectionString = process.env.DATABASE_URL || process.env.NETLIFY_DB_URL;
    if (!connectionString) throw new Error('Banco não configurado');
    const pool = new pg.Pool({connectionString,max:4,connectionTimeoutMillis:3200,idleTimeoutMillis:10000});
    pool.on('error', () => console.error('Conexão Postgres encerrada'));
    hosted = new Db(pool,pool);
  }
  return hosted;
}
let localQueue: Promise<unknown> = Promise.resolve();
export async function transaction<T>(db: Db, action: (tx: Db) => Promise<T>, dry = false, readonly = false): Promise<T> {
  async function run(tx: Db) {
    await tx.exec(readonly ? 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY' : 'BEGIN');
    try {
      if (!readonly) await tx.exec('SELECT pg_advisory_xact_lock(51420918)');
      const result = await action(tx);
      await tx.exec(dry ? 'ROLLBACK' : 'COMMIT');
      return result;
    } catch (error) {
      await tx.exec('ROLLBACK');
      throw error;
    }
  }
  if (!db.pool) {
    const next = localQueue.then(() => run(db));
    localQueue = next.catch(() => {});
    return next;
  }
  const client = await db.pool.connect();
  try { return await run(new Db(client)); }
  finally { client.release(); }
}
export const now = () => new Date().toISOString();
export const today = () => new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(new Date());
export const touch = (db: Db) => db.prepare("INSERT INTO metadata VALUES ('updated',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(now());
export async function recordStatus(db: Db, ad: string, status: string, reason?: string, at = now(), reprovadoEm?: string) {
  const current = await db.prepare('SELECT id FROM anuncio WHERE id=?').get(ad);
  if (!current) throw new Error('Anúncio não encontrado');
  const previous = await db.prepare('SELECT status,reason,seq FROM status_historico WHERE ad=? AND at<=? ORDER BY at DESC,seq DESC LIMIT 1').get(ad,at);
  if (previous?.status === status && status==='reprovado' && reprovadoEm && (reason==null || previous.reason===reason)) {
    await db.prepare('UPDATE status_historico SET reprovado_em=? WHERE seq=? AND reprovado_em IS DISTINCT FROM ?::timestamptz')
      .run(reprovadoEm,previous.seq,reprovadoEm);
    return;
  }
  const actualReason = reason ?? '';
  if (previous?.status === status && previous.reason === actualReason) return;
  await db.prepare('INSERT INTO status_historico(ad,at,status,reason,reprovado_em) VALUES (?,?,?,?,?) ON CONFLICT DO NOTHING')
    .run(ad,at,status,actualReason,reprovadoEm ?? null);
  const latest = (await db.prepare('SELECT status,reason FROM status_historico WHERE ad=? ORDER BY at DESC,seq DESC LIMIT 1').get(ad))!;
  await db.prepare('UPDATE anuncio SET status=?, reason=? WHERE id=?').run(latest.status,latest.reason,ad);
}
export const normalize = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().trim().replace(/\s+/g,' ');
type AdMatch = { id: string | null, reason: string };
export async function matchAd(db: Db, content = '', campaign = '', source = ''): Promise<AdMatch> {
  const no = (reason: string) => ({id:null,reason});
  const linked = (id: string) => ({id,reason:'vinculado'});
  if (normalize(source) === 'bio') return no('bio');
  const raw = content.trim();
  if (!raw) return no('sem_utm_content');

  const embedded = raw.startsWith('{');
  const co = embedded ? raw.match(/"co"\s*:\s*"((?:\\.|[^"\\])*)/)?.[1] : undefined;
  let label = embedded ? co ?? '' : raw;
  if (co) {
    try { label = JSON.parse('"'+co+'"'); } catch { /* A UTM pode ter sido cortada. */ }
  }
  const id = [...label.matchAll(/\|\s*(\d{10,})(?=\D|$)/g)].at(-1)?.[1]
    || (embedded ? raw.match(/"vid"\s*:\s*"(\d{10,})(?="|$)/)?.[1] : undefined);
  if (id) {
    const ad = await db.prepare('SELECT id FROM anuncio WHERE meta=?').get(id);
    return ad ? linked(ad.id) : no('id_nao_cadastrado');
  }

  const separator = label.lastIndexOf('|');
  const name = normalize(separator === -1 ? label : label.slice(0,separator));
  if (!name) return no('sem_nome_ou_id');
  const matches = (await db.prepare('SELECT a.id,a.name,a.campaign,c.name creative,c.aliases FROM anuncio a JOIN criativo c ON c.id=a.creative').all()).filter(row =>
    [row.name,row.creative,...JSON.parse(row.aliases)].some(value=>normalize(value)===name));
  if (matches.length === 0) return no('nome_nao_encontrado');
  if (matches.length === 1) return linked(matches[0].id);
  const parts = campaign.split('|');
  const campaignId = parts.length > 1 ? parts.at(-1)?.trim() : null;
  const campaignName = normalize(parts.slice(0,-1).join('|') || campaign);
  const byCampaign = matches.filter(row => {
    const value = row.campaign || '';
    return (campaignId && value.split('|').at(-1)?.trim() === campaignId)
      || (campaignName && normalize(value.split('|')[0]) === campaignName);
  });
  return byCampaign.length === 1 ? linked(byCampaign[0].id) : no('nome_ambiguo');
}
export async function findAd(db: Db, content = '', campaign = '', source = '') {
  return (await matchAd(db,content,campaign,source)).id;
}
