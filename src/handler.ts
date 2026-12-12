import { reprovados } from './reprovados.ts';
import { listaAnuncios } from './lista.ts';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { normalize, touch, transaction, type Db } from './db.ts';
import { classifyOrder } from './operations.ts';
import { kirvano } from './kirvano.ts';
import { period, report } from './report.ts';
import { update } from './update.ts';
import { shell, loginPage } from './pages.ts';

const headers = {
  'Cache-Control':'no-store',
  'Content-Security-Policy':"default-src 'none'; style-src 'self'; script-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'Referrer-Policy':'strict-origin-when-cross-origin','X-Content-Type-Options':'nosniff'
};
const ttl = 12*60*60;
const equal = (input: string, secret?: string) => Boolean(secret && timingSafeEqual(createHash('sha256').update(input).digest(),createHash('sha256').update(secret).digest()));
const sign = (expires: string) => createHmac('sha256',process.env.SESSION_SECRET || process.env.PAINEL_SENHA || '').update('painel-v1:'+expires).digest('base64url');
const session = (req: Request) => {
  const value = req.headers.get('cookie')?.match(/(?:^|;\s*)painel=([^;]+)/)?.[1] || '';
  const [expires,token] = value.split('.');
  return /^\d{10}$/.test(expires) && Number(expires) > Date.now()/1000 && equal(token || '',sign(expires));
};
const body = (value: any,status = 200) => Response.json(value,{status,headers});
const html = (value: string,status = 200) => new Response(value,{status,headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
const redirect = (to: string, cookie?: string) => new Response(null,{status:303,headers:{...headers,Location:to,...(cookie ? {'Set-Cookie':cookie} : {})}});
const gateway: Record<string,{secret:string, receive:typeof kirvano}> = {kirvano:{secret:'KIRVANO_TOKEN',receive:kirvano}};

async function readBody(req: Request,max: number) {
  const stream = req.body?.getReader();
  if (!stream) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const item = await stream.read();
    if (item.done) break;
    size += item.value.length;
    if (size > max) { await stream.cancel(); throw new Error('Corpo da requisição acima do limite'); }
    chunks.push(item.value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export async function handle(req: Request, getDb: () => Db, ip = 'local') {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/$/,'') || '/';
  const post = req.method === 'POST';
  const api = path.startsWith('/api/');
  const cookie = (value: string, age: number) => `painel=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${url.protocol === 'https:' ? '; Secure' : ''}`;
  try {
    if (path.startsWith('/webhook/')) {
      const [name,requested,...extra] = path.slice('/webhook/'.length).split('/');
      if (extra.length || !Object.hasOwn(gateway,name)) return body({erro:'Gateway não encontrado'},404);
      if (!post) return body({erro:'Use POST'},405);
      const adapter = gateway[name];
      const configured = process.env.KIRVANO_NEGOCIOS ? JSON.parse(process.env.KIRVANO_NEGOCIOS) : {};
      if (process.env[adapter.secret]) configured.kirvano ||= process.env[adapter.secret];
      const verified = Object.entries(configured).filter(([slug,secret]) => /^[a-z0-9][a-z0-9-]*$/.test(slug)
        && typeof secret === 'string' && equal(req.headers.get('security-token') || '',secret));
      if (verified.length !== 1 || (requested && requested !== verified[0][0])) return body({erro:'Token inválido'},401);
      const business = verified[0][0];
      let payload: any;
      try { payload = JSON.parse(await readBody(req,1000000)); }
      catch { return body({erro:'JSON inválido ou acima do limite'},400); }
      return body(await adapter.receive(getDb(),payload,business));
    }
    if (!process.env.PAINEL_SENHA) return html(loginPage('Configure a senha do painel antes de entrar.'),503);
    if (post && req.headers.has('origin') && req.headers.get('origin') !== url.origin) return body({erro:'Origem inválida'},403);
    if (path === '/entrar') {
      if (!post) return session(req) ? redirect('/') : html(loginPage());
      const form = new URLSearchParams(await readBody(req,4096));
      const key = createHmac('sha256',process.env.PAINEL_SENHA).update(ip).digest('hex');
      const stamp = Date.now();
      const limit = await transaction(getDb(),async db => {
        const cutoff = stamp - 15*60000;
        await db.prepare('DELETE FROM login_limit WHERE window_start<?').run(cutoff);
        return db.prepare(`INSERT INTO login_limit VALUES (?,?,1) ON CONFLICT(id) DO UPDATE SET attempts=login_limit.attempts+1
          RETURNING attempts`).get(key,stamp);
      });
      if (limit.attempts > 15) return html(loginPage('Muitas tentativas. Aguarde 15 minutos.'),429);
      if (!equal(form.get('senha') || '',process.env.PAINEL_SENHA)) return html(loginPage('Senha incorreta.'),401);
      const expires = String(Math.floor(stamp/1000)+ttl);
      return redirect('/',cookie(expires+'.'+sign(expires),ttl));
    }
    const authorized = session(req);
    const token = equal(req.headers.get('authorization') || '',process.env.API_TOKEN ? 'Bearer '+process.env.API_TOKEN : undefined);
    if (path === '/api/atualizar' && post) {
      if (!token) return body({erro:'Token inválido'},401);
      return body(await update(getDb(),JSON.parse(await readBody(req,1500000)),url.searchParams.get('dry-run') === '1'));
    }
    if (!authorized) return api ? body({erro:'Entre no painel'},401) : redirect('/entrar');
    if (path === '/sair' && post) return redirect('/entrar',cookie('',0));
    if (path === '/api/reprovados' && req.method === 'GET') {
      return body(await transaction(getDb(),async db=>{
        const result = await reprovados(db,url.searchParams);
        const experts = await db.prepare("SELECT id,name FROM expert WHERE id<>'figurinhas' ORDER BY CASE id WHEN 'carlao' THEN 1 WHEN 'agatha' THEN 2 WHEN 'xicoria' THEN 3 WHEN 'johann' THEN 4 ELSE 5 END").all();
        return {...result,experts,updated:(await db.prepare("SELECT value FROM metadata WHERE key='updated'").get())?.value};
      },false,true));
    }
    if (path === '/api/painel' && req.method === 'GET') {
      const p = period(url.searchParams);
      const op = url.searchParams.get('operacao') || '';
      if (!['','BR','Dólar','unknown'].includes(op)) return body({erro:'Operação inválida'},400);
      return body(await transaction(getDb(),async db => {
        const id = url.searchParams.get('anuncio');
        const view = url.searchParams.get('tela') || '';
        const expert = ['expert','desempenho'].includes(view) ? url.searchParams.get('perfil') || '' : '';
        const listing = view==='anuncios' || view==='expert';
        const exportList = listing && url.searchParams.get('lista')==='completa';
        const data = await report(db,p,op,exportList ? 'copiar' : view,id || '',expert);
        if (view==='desempenho') return {performance:data.performance};
        if (listing) {
          const list = listaAnuncios(data,url.searchParams);
          if (exportList) return {ads:list.rows};
          return {...data,ads:list.rows,list:{page:list.page,pages:list.pages,start:list.start,total:list.total,totals:list.totals}};
        }
        const showDetail = Boolean(id && data.ads.some(ad=>ad.id===id));
        const detail = showDetail ? await db.prepare('SELECT * FROM status_historico WHERE ad=? ORDER BY at DESC,seq DESC').all(id) : [];
        const days = showDetail ? await db.prepare('SELECT * FROM metrica_diaria WHERE ad=? AND day BETWEEN ? AND ? ORDER BY day DESC').all(id,p.start,p.end) : [];
        return {...data,detail,days};
      },false,true));
    }
    if (path === '/api/anuncios-busca' && req.method === 'GET') {
      const term = normalize((url.searchParams.get('q') || '').slice(0,160));
      if (term.length < 2) return body([]);
      const matches = await transaction(getDb(),async db => {
        const rows = await db.prepare(`SELECT a.id,a.meta,a.name,ac.name conta FROM anuncio a JOIN criativo c ON c.id=a.creative
          JOIN conta ac ON ac.id=a.account WHERE c.expert<>'figurinhas' ORDER BY a.day DESC,a.name`).all();
        return rows.filter(row=>[row.name,row.meta,row.conta].some(value=>value && normalize(value).includes(term))).slice(0,25);
      },false,true);
      return body(matches);
    }
    if (path === '/api/links-anuncio' && post) {
      if (!req.headers.get('content-type')?.startsWith('application/json')) return body({erro:'Envie JSON'},415);
      const fields = JSON.parse(await readBody(req,8192));
      return body(await update(getDb(),{...fields,op:'linksAnuncio'}));
    }
    if (path === '/api/produto-oferta' && post) {
      if (!req.headers.get('content-type')?.startsWith('application/json')) return body({erro:'Envie JSON'},415);
      const fields = JSON.parse(await readBody(req,8192));
      return body(await update(getDb(),{...fields,op:'produtoOferta'}));
    }
    if (path === '/api/vincular' && post) {
      if (!req.headers.get('content-type')?.startsWith('application/json')) return body({erro:'Envie JSON'},415);
      const {pedido,cobranca,anuncio} = JSON.parse(await readBody(req,8192));
      return body(await transaction(getDb(),async db => {
        const ad = await db.prepare('SELECT id FROM anuncio WHERE id=?').get(anuncio);
        const sale = await db.prepare("SELECT * FROM venda WHERE gateway='kirvano' AND order_id=? AND charge=?").get(pedido,cobranca);
        if (!ad || !sale) throw new Error('Venda ou anúncio não encontrado');
        const classification = await classifyOrder(db,sale.currency,JSON.parse(sale.product_keys || '[]'),ad.id);
        await db.prepare("UPDATE venda SET ad=?,manual=1,expert=?,operation=?,outside=? WHERE gateway='kirvano' AND order_id=? AND charge=?")
          .run(ad.id,classification.expert,classification.operation,classification.outside,pedido,cobranca);
        await touch(db);
        return {ok:true};
      }));
    }
    if (api) return body({erro:'Rota não encontrada'},404);
    return req.method === 'GET' ? html(shell) : body({erro:'Rota não encontrada'},404);
  } catch (error) {
    const e = error as Error & {code?:string};
    if (path.startsWith('/webhook/')) {
      if (e.message === 'Identificação da venda inválida') return body({erro:e.message},400);
      console.error('Falha ao processar webhook', e.code || e.name);
      return body({erro:'Não foi possível gravar a venda'},503);
    }
    if (e.code || path === '/api/painel' && e.message !== 'Selecione um período válido') {
      console.error('Falha no painel',e.code || e.name);
      return body({erro:'Erro no banco ou dados inválidos. Confira a configuração e o formato enviado.'},e.code?.startsWith('23') ? 400 : 503);
    }
    return body({erro:e instanceof SyntaxError ? 'JSON inválido' : e.message},400);
  }
}
