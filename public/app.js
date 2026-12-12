const content = document.querySelector('#content');
const header = document.querySelector('#header');
const nav = document.querySelector('#nav');
let params = new URLSearchParams(location.search);
const [route = '', identifier = ''] = location.pathname.split('/').filter(Boolean).map(decodeURIComponent);
const q = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const link = (value,label) => /^https?:\/\//i.test(value || '') ? `<a href="${q(value)}" target="_blank" rel="noopener noreferrer">${q(label)} ↗</a>` : '<span class="muted">sem dado</span>';
const hasCreative = value => typeof value === 'string' && /^https?:\/\//i.test(value);
const creativeLink = (value,label) => hasCreative(value)
  ? `<a class="creative-link" href="${q(value)}" rel="noreferrer">${q(label)}</a>`
  : '<span class="no-data">Sem link do criativo</span>';
const number = new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2});
const currencyFormats = new Map();
const money = (value,currency = 'BRL') => {
  if (value == null) return 'sem dado';
  if (!currencyFormats.has(currency)) currencyFormats.set(currency,new Intl.NumberFormat('pt-BR',{style:'currency',currency}));
  return currencyFormats.get(currency).format(value);
};
const human = value => value == null || value === '' ? 'sem dado' : typeof value === 'number' ? number.format(value) : value;
const pct = value => value == null ? 'sem dado' : number.format(value*100)+'%';
const roi = value => value == null ? 'sem dado' : number.format(value)+'×';
const date = value => value ? value.slice(0,10).split('-').reverse().join('/') : 'sem dado';
const opName = value => value === 'BR' ? 'Brasil (R$)' : value === 'Dólar' ? 'Dólar (US$)' : 'Operação não identificada';
const present = (value,kind) => kind === 'money' ? money(value) : kind === 'pct' ? pct(value) : kind === 'roi' ? roi(value) : human(value);
const titleFor = { '':'Resumo',anuncios:'Completa',expert:'Expert',levas:'Levas',contas:'Contas',anuncio:'Detalhe do anúncio',vendas:'Vendas da Kirvano',reprovados:'Reprovados' };
const metrics = [['sales','Vendas'],['revenue','Faturamento','money'],['spend','Gasto','money'],['profit','Lucro','money'],['roi','ROI','roi']];
const statusList = ['rodando','em análise','reprovado','conta caiu','pausado','programado','aprovado'];
const colors = {rodando:'good',ativa:'good',aprovado:'good','em análise':'warn',programado:'warn','sem acesso':'warn',reprovado:'bad','conta caiu':'bad',desativada:'bad'};
const status = value => `<span class="pill ${colors[value] || 'muted'}">${q(human(value))}</span>`;
const escPath = id => encodeURIComponent(id);
const option = (key,label,current) => `<option value="${q(key)}"${String(key) === String(current) ? ' selected' : ''}>${q(label)}</option>`;
function url(path, filters = {}) {
  const next = new URLSearchParams();
  for (const field of ['periodo','inicio','fim','operacao']) if (params.has(field)) next.set(field,params.get(field));
  for (const [name,value] of Object.entries(filters)) value ? next.set(name,value) : next.delete(name);
  return path+(next.size ? '?'+next : '');
}
const adUrl = id => url('/anuncio/'+escPath(id));
const navLink = (path,label,icon='') => `<a class="nav-link" href="${q(url(path))}" ${location.pathname === path ? 'aria-current="page"' : ''}><span class="nav-icon" aria-hidden="true">${icon}</span>${q(label)}</a>`;
const empty = (label = 'Sem dado para os filtros atuais.') => `<p class="empty">${q(label)}</p>`;
const panel = (label, body, side = '') => `<section class="panel"><div class="panel-head"><h2>${q(label)}</h2>${side}</div>${body}</section>`;
const table = (columns,rows, classes='') => rows.length ? `<div class="table-wrap ${classes}" tabindex="0" role="region" aria-label="Tabela com rolagem horizontal"><table role="table"><thead role="rowgroup"><tr role="row">${columns.map(x=>'<th role="columnheader" scope="col">'+x+'</th>').join('')}</tr></thead><tbody role="rowgroup">${rows.join('')}</tbody></table></div>` : empty();
let data;
let page = 1;
let sortBy = params.get('ordem') || 'day';
let direction = params.get('sentido') === 'asc' ? 1 : -1;
const defaults = ['name','account','operation','day','effective','sales','cpa','spend','revenue','roi','links'];
const columns = [
  ['name','Anúncio'],['expert','Expert'],['account','Conta'],['batch','Leva'],['operation','Operação'],['day','Data de subida'],
  ['effective','Status'],['reason','Motivo da recusa'],['sales','Vendas'],['cpa','CPA (R$)','money'],['spend','Gasto (R$)','money'],['revenue','Faturamento (R$)','money'],
  ['roi','ROI','roi'],['hook','Hook','pct'],['body','Body','pct'],['ctr','CTR','pct'],['cpc','CPC (R$)','money'],['cpm','CPM (R$)','money'],['clicks','Cliques'],['impressions','Impressões'],['links','Links']
];
let shown;
try { shown = JSON.parse(localStorage.getItem('painel-colunas') || 'null') || defaults; } catch { shown = defaults; }
const experts = id => data.experts.find(item => item.id === id)?.name;
const accounts = id => data.accounts.find(item => item.id === id)?.name;
let scope = params.get('operacao') || '';
const rowsAt = list => list.filter(item => !item.day || item.day >= data.period.start && item.day <= data.period.end);
function filters() {
  const p = params.get('periodo') || '30';
  return `<form id="filters" class="toolbar">
    ${route === 'anuncios' || route === 'expert' ? `<label class="stretch">Buscar anúncio<input type="search" name="busca" placeholder="Nome, criativo ou ID" value="${q(params.get('busca'))}"></label>` : ''}
    <label>Período<select name="periodo">${[['hoje','Hoje'],['ontem','Ontem'],['7','Últimos 7 dias'],['30','Últimos 30 dias'],['custom','Personalizado'],['todos','Todo o histórico']].map(([id,label])=>option(id,label,p)).join('')}</select></label>
    <label data-custom ${p === 'custom' ? '' : 'hidden'}>De<input name="inicio" type="date" value="${q(params.get('inicio') || '')}"></label>
    <label data-custom ${p === 'custom' ? '' : 'hidden'}>Até<input name="fim" type="date" value="${q(params.get('fim') || '')}"></label>
    <label>Operação<select name="operacao">${['','BR','Dólar','unknown'].map(id => option(id,id ? opName(id) : 'Todas as operações',scope)).join('')}</select></label>
    ${route === 'anuncios' || route === 'expert' ? listFilters() : ''}
    <button class="primary">Aplicar filtros</button></form>`;
}
function listFilters() {
  return `${route === 'anuncios' ? `<label>Expert<select name="expert">${option('','Todos',params.get('expert'))}${data.experts.map(e=>option(e.id,e.name,params.get('expert'))).join('')}</select></label>` : ''}
  <label>Conta<select name="conta">${option('','Todas',params.get('conta'))}${data.accounts.map(a=>option(a.id,a.name,params.get('conta'))).join('')}</select></label>
  <label>Leva<select name="leva">${option('','Todas',params.get('leva'))}${data.batches.map(b=>option(b.id,b.name,params.get('leva'))).join('')}</select></label>
  <label>Status<select name="status">${option('','Todos',params.get('status'))}${statusList.map(s=>option(s,s,params.get('status'))).join('')}</select></label>`;
}
function updateAge(value) {
  if (!value) return 'Sem atualização';
  const minutes = Math.max(0,Math.floor((Date.now()-Date.parse(value))/60000));
  return minutes === 0 ? 'Atualizado agora' : 'Atualizado há '+(minutes < 60 ? minutes+' min' : minutes < 1440 ? Math.floor(minutes/60)+' h' : Math.floor(minutes/1440)+' d');
}
function tiles(total) {
  return `<div class="tiles">${metrics.map(([key,label,kind])=>`<div class="tile tile-${key}"><small>${label}${kind === 'money' ? ' (R$)' : ''}</small><strong class="value ${total[key] == null ? 'missing' : key === 'profit' ? total[key] < 0 ? 'bad' : 'good' : ''}">${q(present(total[key],kind))}</strong></div>`).join('')}</div>`;
}
function counters(total) {
  const group = (title, values, items) => `<div class="status-group"><h3>${title}</h3><div class="counts">${items.map(([key,label,color]) => `<div class="count"><span class="status-dot ${color}"></span><span>${label}</span><strong>${q(human(values?.[key]))}</strong></div>`).join('')}</div></div>`;
  return `<div class="status-groups">${group('Anúncios',total.counts,[['rodando','Rodando','good'],['em análise','Em análise','warn'],['reprovado','Reprovados','bad'],['conta caiu','Em contas caídas','bad']])}
    ${group('Contas',total.accounts,[['ativa','Ativas','good'],['caída','Caídas','bad']])}</div>`;
}
function rateLine(t) {
  const dollars = t.native?.USD;
  return `<p class="note">${dollars && (dollars.revenue != null || dollars.spend != null) ? 'Em dólar · Faturamento '+money(dollars.revenue,'USD')+' · Gasto '+money(dollars.spend,'USD')+'. ' : ''}${t.rates.length ? 'Cotação usada em R$ · '+q(t.rates.join(' · '))+'. ' : ''}${t.missingFx ? 'Há valores aguardando cotação. ' : ''}${t.sources.length ? 'Fontes dos dados disponíveis · '+q(t.sources.join(' · ')) : 'Fontes · sem dado'}</p>`;
}
function operationTable(expert) {
  const rows = (expert ? data.expertOperations.filter(row=>row.expert===expert) : data.operationTotals).filter(row => !scope || row.op === scope).map(row =>
    `<tr><td><a href="${q(url(expert ? '/expert/'+expert : '/', {operacao:row.op}))}">${q(opName(row.op))}</a></td><td>${q(human(row.sales))}</td><td>${q(money(row.native.USD.revenue,'USD'))}</td><td>${q(money(row.native.USD.spend,'USD'))}</td><td>${q(money(row.revenue))}</td><td>${q(money(row.spend))}</td><td>${q(money(row.profit))}</td><td>${q(roi(row.roi))}</td><td>${q(row.rates.join(' · ') || 'sem dado')}</td></tr>`);
  return rows.length ? panel(expert ? 'Operações de '+experts(expert) : 'Resultados por operação',table(['Operação','Vendas','Faturamento US$','Gasto US$','Faturamento R$','Gasto R$','Lucro R$','ROI','Cotação usada em R$'],rows)) : '';
}
function expertTable() {
  return table(['Expert',...metrics.map(([,label])=>label),'Rodando','Em análise','Reprovados','Anúncios em contas caídas','Contas ativas / caídas'],data.experts.map(e=>
    `<tr><td><a href="${q(url('/expert/'+e.id))}">${q(e.name)}</a></td>${metrics.map(([key,,kind])=>`<td>${q(present(e[key],kind))}</td>`).join('')}${statusList.slice(0,4).map(key=>`<td>${q(human(e.counts[key]))}</td>`).join('')}<td>${q(human(e.accounts.ativa))} / ${q(human(e.accounts.caída))}</td></tr>`));
}
function ranking(expert) {
  const ranked = data.ranking.filter(row => !expert || row.expert === expert).slice(0,5);
  return ranked.length ? `<ol class="rank">${ranked.map((r,i)=>`<li><span class="rank-number" aria-hidden="true">${i+1}</span>
    <div class="rank-name"><strong>${q(r.name)}</strong><small>${q(experts(r.expert))}</small>
    <meter min="0" max="${ranked[0].sales}" value="${r.sales}" aria-label="Vendas em relação ao primeiro colocado"></meter></div>
    <div class="rank-value"><strong>${q(human(r.sales))}</strong>${creativeLink(r.video,'Abrir criativo')}</div></li>`).join('')}</ol>` : empty('Sem vendas atribuídas a criativos no período.');
}
function alerts(expert) {
  const accountAlerts = data.accounts.filter(a=>(!expert || a.members.some(m=>m.expert===expert)) && ['desativada','sem acesso'].includes(a.status))
    .map(a=>['bad',a.name+' · '+a.status,url('/contas',{conta:a.id})]);
  const single = data.experts.filter(e=>(!expert || e.id===expert) && e.accounts.ativa===1).map(e=>['warn',e.name+' tem só uma conta ativa',url('/expert/'+e.id)]);
  const rejected = data.rejectedSellers.filter(r=>!expert || r.expert===expert).map(r=>['bad','Reprovado com venda · '+r.name,adUrl(r.id)]);
  const all = [...single,...rejected,...accountAlerts];
  return all.length ? `<ul class="alerts">${all.map(([tone,label,href])=>`<li><span class="alert-mark ${tone}"></span><span><a href="${q(href)}">${q(label)}</a></span></li>`).join('')}</ul>` : empty('Nenhum aviso para este filtro.');
}
function saleResult(count, zeroConfirmed = false) {
  if (count == null) return '<span class="no-data">Vendas sem dado</span>';
  if (count === 0) return zeroConfirmed ? '<span class="pill warn">Não vendeu</span>' : '<span class="pill">0 vendas registradas</span>';
  return `<span class="pill good">${q(human(count))} ${count === 1 ? 'venda' : 'vendas'}</span>`;
}
let reviewMode = '';
let reviewLimit = '';
try { reviewLimit = localStorage.getItem('painel-cpa-limite') || ''; } catch {}
let reviewExpert = '';
let reviewSort = 'sales';
let reviewPage = 1;
function performancePanel(expert) {
  return `<details class="panel performance-review" data-performance="${q(expert)}">
    <summary><strong>Desempenho por criativo</strong></summary>
    <div class="performance-body">
      <p class="note">Vendas da UTMify e do webhook agrupadas por criativo. CPA e ROI usam o gasto registrado no período.</p>
      <div class="form-grid performance-controls">
        ${expert ? '' : `<label>Expert<select data-review="expert">${option('','Todos',reviewExpert)}${data.experts.map(e=>option(e.id,e.name,reviewExpert)).join('')}</select></label>`}
        <label>Resultado<select data-review="mode">${[['','Todos'],['sold','Com vendas'],['zero','Não vendeu'],['unknown','Gasto com vendas sem dado'],['high','CPA acima da meta'],['lowRoi','ROI abaixo de 1×']].map(([key,label])=>option(key,label,reviewMode)).join('')}</select></label>
        <label>Ordenar por<select data-review="sort">${[['sales','Mais vendas'],['spend','Maior gasto'],['cpa','Maior CPA'],['roi','Maior ROI']].map(([key,label])=>option(key,label,reviewSort)).join('')}</select></label>
        <label>Meta de CPA (R$)<input data-review="limit" inputmode="decimal" value="${q(reviewLimit)}" placeholder="Ex.: 60"></label>
      </div>
      <div data-performance-results aria-live="polite"></div>
    </div></details>`;
}
const performanceQueries = new Map();
async function renderPerformance(section) {
  const output=section.querySelector('[data-performance-results]');
  const query=new URLSearchParams(reportQuery());
  for (const key of ['busca','conta','leva','status','expert','ordem','sentido','pagina','anuncio']) query.delete(key);
  query.set('tela','desempenho');
  if (section.dataset.performance) query.set('perfil',section.dataset.performance);
  const path='/api/painel?'+query;
  try {
    if (!performanceQueries.has(path)) {
      output.textContent='Carregando desempenho…';
      const request=fetch(path).then(async response=>{
        if (!response.ok) throw new Error('Não foi possível carregar o desempenho.');
        return (await response.json()).performance;
      }).catch(error=>{performanceQueries.delete(path);throw error;});
      performanceQueries.set(path,request);
    }
    const results=await performanceQueries.get(path);
    if (section.isConnected && section.open) showPerformance(section,output,results);
  } catch(error) { output.textContent=error.message; }
}
function showPerformance(section,output,results) {
  const limit=Number(reviewLimit.replace(',','.'));
  const expert=section.dataset.performance || reviewExpert;
  const matches = {
    sold:r=>r.sales>0,zero:r=>r.zeroConfirmed,unknown:r=>r.sales==null && r.spend>0,
    high:r=>limit>0 && r.cpa!=null && r.cpa>limit,lowRoi:r=>r.roi!=null && r.roi<1
  };
  const filtered=results.filter(r=>(!expert || r.expert===expert) && (!matches[reviewMode] || matches[reviewMode](r)));
  filtered.sort((a,b)=>(b[reviewSort] ?? -1)-(a[reviewSort] ?? -1) || a.name.localeCompare(b.name,'pt-BR'));
  const pages=Math.max(1,Math.ceil(filtered.length/25));
  reviewPage=Math.min(reviewPage,pages);
  const start=(reviewPage-1)*25;
  const rows=filtered.slice(start,start+25);
  const needLimit=reviewMode==='high' && !(limit>0);
  const labels=['Criativo','Expert','Vendas','Gasto (R$)','Faturamento (R$)','CPA (R$)','ROI'];
  const cells = rows.map(r=>{
    const detail= r.sources?.join(' · ');
    const high=limit>0 && r.cpa!=null && r.cpa>limit;
    const content=[`<strong>${q(r.name)}</strong>${r.video ? ' '+creativePerformanceLink(r.video) : ''}`,q(experts(r.expert)),saleResult(r.sales,r.zeroConfirmed),
      q(money(r.spend)),q(money(r.revenue)),q(money(r.cpa))+(high ? ' <span class="pill warn">CPA alto</span>' : ''),q(roi(r.roi))];
    return `<tr role="row">${content.map((value,i)=>`<td role="cell" title="${q(detail)}"${i===0?' class="name"':''}>${i ? `<span class="cell-label" aria-hidden="true">${labels[i]}</span>` : ''}${value}</td>`).join('')}</tr>`;
  });
  output.innerHTML=needLimit ? empty('Informe sua meta de CPA para comparar.')
    : !rows.length ? empty('Sem criativos com esse resultado no período.') : table(labels,cells,'ads-table performance-table')+
      `<nav class="pagination" aria-label="Paginação dos criativos"><span>${start+1}–${start+rows.length} de ${filtered.length}</span>
      <button data-review-page="${reviewPage-1}" ${reviewPage===1?'disabled':''}>Anterior</button><button data-review-page="${reviewPage+1}" ${reviewPage===pages?'disabled':''}>Próxima</button></nav>`;
}
function creativePerformanceLink(url) {
  return link(url,'Criativo');
}
content.addEventListener('toggle',event=>{
  if (event.target.matches('.performance-review') && event.target.open) renderPerformance(event.target);
},true);
content.addEventListener('change',event=>{
  const t=event.target;
  if (!t.dataset.review) return;
  if (t.dataset.review==='mode') reviewMode=t.value;
  if (t.dataset.review==='expert') reviewExpert=t.value;
  if (t.dataset.review==='sort') reviewSort=t.value;
  if (t.dataset.review==='limit') {
    reviewLimit=t.value.trim();
    localStorage.setItem('painel-cpa-limite',reviewLimit);
  }
  reviewPage=1;
  renderPerformance(t.closest('.performance-review'));
});
content.addEventListener('click',event=>{
  const button=event.target.closest('[data-review-page]');
  if (!button) return;
  reviewPage=Number(button.dataset.reviewPage);
  const section=button.closest('.performance-review');
  renderPerformance(section);
  section.querySelector('.performance-controls').scrollIntoView({block:'start'});
});

function overview(expert) {
  const total = expert || data.totals;
  const range = params.get('periodo') === 'todos' ? 'Todo o histórico' : data.period.start === data.period.end ? date(data.period.start) : date(data.period.start)+' a '+date(data.period.end);
  return `<div class="panels">
    <section class="performance"><div class="panel-head"><h2>Desempenho do período</h2><span class="period-range">${q(range)}</span></div>
      ${tiles(total)}${rateLine(total)}</section>
    ${performancePanel(expert?.id)}
    <div class="status-board">${panel('Situação atual',counters(total))}</div>
    <div class="split">${panel('Top 5 criativos por vendas',ranking(expert?.id))}${panel('Avisos',alerts(expert?.id),`<a class="panel-link" href="${q(url('/contas'))}">Ver contas →</a>`)}</div>
    ${expert ? operationTable(expert.id) : panel('Resultados por expert',expertTable())}
    ${expert ? '' : '<div class="split">'+operationTable()+operationTable('carlao')+'</div>'}</div>`;
}
function accountCards(list) {
  return list.length ? `<div class="grid">${list.map(a=>`<article class="account">
    <div class="panel-head"><h2>${q(a.name)}</h2>${status(a.status)}</div>
    <p class="card-meta">${q(a.members.map(m=>experts(m.expert)).join(', ') || 'Expert sem dado')}</p>
    <dl class="card-stats"><div><dt>Vendas</dt><dd>${q(human(a.sales))}</dd></div><div><dt>Gasto (R$)</dt><dd>${q(money(a.spend))}</dd></div>
    <div><dt>Anúncios rodando</dt><dd>${a.running.length || 'sem dado'}</dd></div></dl>
    <details class="card-details"><summary>Detalhes da conta</summary><dl class="dl"><dt>ID</dt><dd>${q(a.id)}</dd><dt>BM</dt><dd>${q(human(a.bm))}</dd>
      <dt>Operações</dt><dd>${q(a.operations.map(opName).join(', ') || 'sem dado')}</dd><dt>Quando caiu</dt><dd>${date(a.fallen)}</dd><dt>Motivo</dt><dd>${q(human(a.reason))}</dd>
      ${a.members.map(m=>`<dt>Pixel · ${q(experts(m.expert))}</dt><dd>${q(human(m.pixel))}</dd><dt>Página</dt><dd>${q(human(m.page))}</dd>`).join('')}</dl>
      ${a.running.length ? '<ul class="scroll-list">'+a.running.map(r=>`<li><a href="${q(adUrl(r.id))}">${q(r.name)}</a></li>`).join('')+'</ul>' : ''}</details>
    ${rateLine(a)}<p><a href="${q(url('/anuncios',{conta:a.id,periodo:'todos'}))}">Ver anúncios da conta →</a></p></article>`).join('')}</div>` : empty();
}
function batchCards(list) {
  return list.length ? `<div class="grid">${list.map(b=>{
    const effective = ['desativada','sem acesso'].includes(b.accountStatus);
    return `<article class="batch"><h2><a href="${q(url('/anuncios',{leva:b.id,periodo:'todos'}))}">${q(b.name)}</a></h2>
      <p class="muted">${date(b.day)} · ${q(accounts(b.account) || human(b.account))}</p>
      <p>${b.origin ? link(b.origin,'Abrir origem') : 'Origem · sem dado'}</p>
      <dl class="dl"><dt>Anúncios</dt><dd>${q(human(scope ? b.known : (b.reported ?? b.known)))}</dd>
      <dt>Aprovados</dt><dd>${q(human((!scope ? b.approved : null) ?? b.counts.aprovado))}</dd>
      <dt>Reprovados</dt><dd>${q(human((!scope ? b.rejected : null) ?? b.counts.reprovado))}</dd>
      <dt>Rodando</dt><dd>${q(human(effective ? 0 : (!scope ? b.running : null) ?? b.counts.rodando))}</dd>
      <dt>Vendas</dt><dd>${q(human(b.sales))}</dd><dt>Gasto em R$</dt><dd>${q(money(b.spend))}</dd></dl>${rateLine(b)}</article>`;
  }).join('')}</div>` : empty();
}
function adList() {
  const visibleRows=data.ads;
  const {total,pages,start,totals}=data.list;
  page=data.list.page;
  const paging=pages>1 ? `<nav class="pagination" aria-label="Paginação dos anúncios"><span>${start+1}–${start+visibleRows.length} de ${total}</span>
    <button data-page="${page-1}" ${page===1?'disabled':''}>Anterior</button><button data-page="${page+1}" ${page===pages?'disabled':''}>Próxima</button></nav>` : '';
  const cellVal = (a,key) => ({expert:experts(a.expert),account:a.accountName,batch:a.batchName})[key] ?? a[key];
  const summary=total ? `<dl class="list-total"><div><dt>Vendas</dt><dd>${q(human(totals.sales))}</dd></div><div><dt>Faturamento (R$)</dt><dd>${q(money(totals.revenue))}</dd></div><div><dt>Gasto (R$)</dt><dd>${q(money(totals.spend))}</dd></div></dl>` : '';
  const visible = columns.filter(([key])=>shown.includes(key) || key==='name');
  const renderCell = (a,key,kind) => {
    if (key==='name') return `<a href="${q(adUrl(a.id))}">${q(a.name)}</a>`;
    if (key==='day') return date(a.day);
    if (key==='effective') return status(a.effective);
    if (key==='sales') return saleResult(a.sales);
    if (key==='operation') return q(opName(a.operation));
    if (key==='links') return `<div class="creative-actions">${creativeLink(a.video,'Abrir criativo')}${a.facebook ? link(a.facebook,'Ver anúncio') : '<span class="no-data">Sem link público do Facebook</span>'}${a.destination ? link(a.destination,'Site') : ''}</div>`;
    const value = present(cellVal(a,key),kind);
    return value === 'sem dado' ? '<span class="no-data">sem dado</span>' : q(value);
  };
  const colpicker = `<details class="columns"><summary>Escolher colunas</summary><div>${columns.filter(([key])=>key!=='name').map(([key,label])=>`<label><input type="checkbox" data-column="${key}" ${shown.includes(key)?'checked':''}>${label}</label>`).join('')}</div></details>`;
  return `<div class="table-tools"><strong>${total} ${total===1?'anúncio encontrado':'anúncios encontrados'}</strong><div class="actions">${colpicker}<button id="copy" ${total?'':'disabled'}>Copiar pro WhatsApp</button></div></div>${
    summary+table(visible.map(([key,label])=> key==='links'? label:`<button data-sort="${key}">${label}${sortBy===key?(direction===1?' ↑':' ↓'):''}</button>`),
      visibleRows.map(a=>`<tr role="row">${visible.map(([key,label,kind])=>`<td role="cell" data-key="${key}" class="${key==='name'?'name':key==='reason'?'notes':''}">${key==='name' || key==='links' ? '' : `<span class="cell-label" aria-hidden="true">${label}</span>`}${renderCell(a,key,kind)}</td>`).join('')}</tr>`),'ads-table')+paging}</div>`;
}
function detail(a) {
  if (!a) return empty('Anúncio indisponível para a operação selecionada.');
  const facts = [['Expert',experts(a.expert)],['Conta',a.accountName],['Leva',a.batchName],['Criativo',a.creativeName],['ID do criativo',a.creative],['ID interno',a.id],['ID Meta',a.meta],['Campanha',a.campaign],['Operação do anúncio',opName(a.operation)],['Operação da campanha',opName(a.campaign_operation)],['Subida',date(a.day)],['Motivo da recusa',a.reason],['Fonte',a.source]];
  const videoLabel = a.video?.includes('drive.google.com') ? 'Abrir criativo no Drive' : 'Abrir criativo';
  return `<div class="panels">${tiles(a)}${panel('Dados do anúncio',`
    <div class="statline">${status(a.effective)}${a.effective!==a.status ? '<span class="muted">Status anterior · '+q(human(a.status))+'</span>' : ''}</div>
    <div class="actions button-group">${creativeLink(a.video,videoLabel)}${a.facebook ? link(a.facebook,'Ver anúncio no Facebook') : '<span class="no-data">Sem link público do Facebook</span>'}${a.destination ? link(a.destination,'Abrir site de destino') : ''}
    ${hasCreative(a.video) ? `<button id="copy-link" data-value="${q(a.video)}">Copiar link do criativo</button>` : ''}</div>
    <details class="edit-links"><summary>Editar links</summary>
      <form class="form-grid" data-ad-links="${q(a.id)}">
        <label>Link público do Facebook<input name="facebook" type="url" placeholder="Biblioteca da Meta ou post público" value="${q(a.facebook)}"></label>
        <label>Link do criativo<input name="video" type="url" placeholder="Drive ou site do criativo" value="${q(a.video)}"></label>
        <label>Site de destino<input name="destino" type="url" value="${q(a.destination)}"></label>
        <button class="primary">Salvar links</button>
      </form></details>
    <dl class="dl">${facts.map(([k,v])=>`<dt>${q(k)}</dt><dd>${q(human(v))}</dd>`).join('')}</dl>
    <div class="statline">${saleResult(a.sales)}<span class="pill">CPA · ${money(a.cpa)}</span><span class="pill">CPC · ${money(a.cpc)}</span><span class="pill">CPM · ${money(a.cpm)}</span></div>
    <div class="statline"><span class="pill">Hook · ${pct(a.hook)}</span><span class="pill">Body · ${pct(a.body)}</span><span class="pill">CTR · ${pct(a.ctr)}</span></div>${rateLine(a)}`)}
    ${panel('Histórico de status',table(['Data','Status','Motivo'],data.detail.map(h=>`<tr><td>${date(h.at)}${h.at.includes('T') ? ' '+new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',timeStyle:'short'}).format(new Date(h.at)):''}</td><td>${status(h.status)}</td><td>${q(human(h.reason))}</td></tr>`)))}
    ${panel('Métricas diárias',table(['Data','Gasto original','Cotação','Impressões','Views 3s','Views 75%','Cliques','Fonte'],data.days.map(m=>`<tr><td>${date(m.day)}</td><td>${q(money(m.spend,m.currency))}</td><td>${q(human(m.fx))}</td><td>${q(human(m.impressions))}</td><td>${q(human(m.views3))}</td><td>${q(human(m.views75))}</td><td>${q(human(m.clicks))}</td><td>${q(m.source)}</td></tr>`)))}</div>`;
}
function salesPage() {
  const saleCards = data.unmatched.filter(s=>!s.day || s.day >= data.period.start && s.day <= data.period.end).map(s=>{
    const tracking = JSON.parse(s.utm);
    const title = s.outside ? 'Fora dos experts' : !s.ad ? tracking.utm_source?.trim().toLowerCase()==='bio' ? 'Bio' : !tracking.utm_content ? 'Sem UTM de anúncio' : 'Anúncio não encontrado' : !s.operation ? 'Operação não identificada' : 'Produto e anúncio divergentes';
    return `<article class="account"><div class="panel-head"><h3>${q(s.product || 'Produto sem dado')}</h3><span class="pill warn">${title}</span></div>
    <p>${q(s.business || 'Kirvano')} · Pedido ${q(s.order_id)}${s.charge > 1 ? ' · cobrança '+s.charge : ''} · ${date(s.day)}</p>
    <p>${q(human(s.status))} · ${q(money(s.amount,s.currency || 'BRL'))} · ${q(experts(s.expert) || 'expert sem dado')}</p>
    <p class="note">${q(JSON.parse(s.utm).utm_content || 'UTM do anúncio sem dado')}</p>
    <p class="note">${q(JSON.parse(s.product_keys || '[]').filter(key=>!key.startsWith('nome:')).join(' · '))}</p>
    ${s.outside ? '' : `<form class="form-grid" data-sale="${q(s.order_id)}" data-charge="${s.charge}">
      <label>Buscar anúncio<input type="search" data-sale-search placeholder="Nome, conta ou ID Meta"></label>
      <label>Anúncio<select name="anuncio" required><option value="">Escolha o anúncio</option>${s.ad ? option(s.ad,s.adName || s.ad,s.ad) : ''}</select></label><button>Vincular</button></form>`}</article>`;
  });
  const map = table(['Tipo','Código ou moeda|nome','Expert','Operação','Editar'],data.mappings.map(row=>
    `<tr><td>${q(row.kind)}</td><td>${q(row.code)}</td><td>${q(experts(row.expert))}</td><td>${q(opName(row.operation))}</td><td><button data-mapping="${q(JSON.stringify(row))}">Editar</button></td></tr>`));
  return `<div class="panels">${panel('Vendas sem anúncio e outras atribuições pendentes',saleCards.length?`<div class="grid">${saleCards.join('')}</div>`:empty('Nenhuma venda pendente no período.'))}
    ${panel('Mapa de produtos e ofertas',`<form id="mapping" class="form-grid"><label>Tipo<select name="tipo"><option value="produto">ID do produto</option><option value="oferta">ID da oferta</option><option value="nome">Nome + moeda</option></select></label>
    <label>Código ou moeda|nome<input name="codigo" required placeholder="ID ou BRL|Nome do produto"></label>
    <label>Expert<select name="expert">${data.experts.map(e=>option(e.id,e.name)).join('')}</select></label>
    <label>Operação<select name="operacao">${['BR','Dólar'].map(op=>option(op,opName(op))).join('')}</select></label>
    <button class="primary">Salvar vínculo</button><button name="remover" value="1" type="submit">Remover vínculo</button></form><p class="note">A oferta tem prioridade sobre o produto. O nome é comparado junto com a moeda.</p><br>${map}`)}</div>`;
}
function rejectedPage() {
  return `<form class="toolbar" id="reprovados-filters">
    <label>Dia da reprovação<input type="date" name="dia" value="${q(data.day)}" required></label>
    <label><span id="reprovados-expert-label">Expert</span><select name="expert" aria-labelledby="reprovados-expert-label">${option('','Todos',data.expert)}${data.expertOptions.map(e=>option(e.id,e.name,data.expert)).join('')}</select></label>
    <button class="primary">Aplicar filtros</button>
  </form>
  <section class="panel rejected-message">
    <div class="panel-head"><h2><label for="mensagem-reprovados">Mensagem do WhatsApp</label></h2>
    <button class="primary" id="copiar-reprovados">Copiar mensagem</button></div>
    <p class="note rejected-note">A mensagem inclui apenas reprovações com data confirmada.</p>
    <textarea id="mensagem-reprovados" readonly rows="18" spellcheck="false">${q(data.message)}</textarea>
  </section>`;
}
async function copyRejected() {
  const field = document.querySelector('#mensagem-reprovados');
  if (!field) return;
  try {
    await navigator.clipboard.writeText(field.value);
    message('Mensagem copiada.');
  } catch {
    field.focus();
    field.select();
    field.setSelectionRange(0,field.value.length);
    if (document.execCommand('copy')) message('Mensagem copiada.');
    else message('Texto selecionado. Use Copiar no seu celular.');
  }
}
function render() {
  const id = route === 'expert' ? identifier : undefined;
  const expert = data.experts.find(e=>e.id===id);
  const ad = route==='anuncio' ? data.ads.find(a=>a.id===identifier) : null;
  nav.innerHTML=[navLink('/','Resumo','◫'),navLink('/anuncios','Completa','☷'),navLink('/reprovados','Reprovados','⊘'),navLink('/levas','Levas','▤'),navLink('/contas','Contas','◉'),navLink('/vendas','Vendas da Kirvano','◈'),
    '<div class="nav-label">Experts</div>',...data.experts.map(e=>navLink('/expert/'+e.id,e.name,'·')),
    `<label class="mobile-experts"><span>Experts</span><select id="mobile-expert">${option('','Escolher expert',id)}${data.experts.map(e=>option(e.id,e.name,id)).join('')}</select></label>`].join('');
  const title=expert?.name || (route==='anuncio' ? ad?.name : '') || titleFor[route] || 'Painel de anúncios';
  document.title=title+' · Painel Ads';
  header.innerHTML=`<div class="heading">${route==='anuncio' ? `<a class="back-link" href="${q(url('/anuncios'))}">← Todos os anúncios</a>` : ''}<h1>${q(title)}</h1></div><span class="updated muted">${updateAge(data.updated)}</span>`;
  if (route==='reprovados') {
    content.innerHTML=rejectedPage();
    return;
  }
  let view;
  if (route==='anuncios') view=performancePanel(params.get('expert'))+'<section id="ad-list">'+adList()+'</section>';
  else if (route==='expert' && expert) view=overview(expert)+`<div class="panels later">${panel('Contas',accountCards(data.accounts.filter(a=>a.members.some(m=>m.expert===id))))}
    ${panel('Levas',batchCards(rowsAt(data.batches.filter(b=>b.expert===id))))}${panel('Anúncios','<div id="ad-list">'+adList()+'</div>')}</div>`;
  else if (route==='contas') view=accountCards(data.accounts.filter(a=>!params.get('conta') || params.get('conta')===a.id));
  else if (route==='levas') view=batchCards(rowsAt(data.batches));
  else if (route==='anuncio') view=detail(ad);
  else if (route==='vendas') view=salesPage();
  else view=overview();
  content.innerHTML=filters()+view;
}
let timer;
function message(text) {
  const toast=document.querySelector('#toast');
  toast.textContent=text;
  clearTimeout(timer);
  timer=setTimeout(()=>toast.textContent='',5500);
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); message('Copiado.'); }
  catch { message('O navegador bloqueou a cópia.'); }
}
nav.addEventListener('change',event=>{
  if (event.target.id==='mobile-expert' && event.target.value) location.assign(url('/expert/'+event.target.value));
});
function refreshList(keepColumns = false) {
  const list = content.querySelector('#ad-list');
  if (!list) return;
  list.innerHTML = adList();
  if (keepColumns) list.querySelector('.columns').open = true;
}
function reportQuery() {
  if (route==='reprovados') {
    const filters = new URLSearchParams();
    for (const key of ['dia','expert']) if (params.get(key)) filters.set(key,params.get(key));
    return filters.toString();
  }
  const activePeriod = params.get('periodo') || '30';
  const query = new URLSearchParams({tela:route || 'resumo',periodo:activePeriod});
  for (const field of activePeriod === 'custom' ? ['inicio','fim','operacao'] : ['operacao']) {
    if (params.get(field)) query.set(field,params.get(field));
  }
  if (route==='anuncio') query.set('anuncio',identifier);
  if (route==='expert') query.set('perfil',identifier);
  if (route==='anuncios' || route==='expert') {
    for (const key of ['busca','conta','leva','status','expert']) if(params.get(key)) query.set(key,params.get(key));
    query.set('ordem',sortBy);
    query.set('sentido',direction===1 ? 'asc' : 'desc');
    query.set('pagina',page);
  }
  return query.toString();
}
let loadedQuery;
let pending;
async function fetchData(listOnly = false) {
  const query = reportQuery();
  pending?.abort();
  const controller = new AbortController();
  pending=controller;
  const endpoint=route==='reprovados' ? '/api/reprovados' : '/api/painel';
  const response = await fetch(endpoint+'?'+query,{signal:controller.signal});
  if (response.status===401) return location.assign('/entrar');
  const result = await response.json();
  if (!response.ok) throw new Error(result.erro);
  if (controller.signal.aborted) return;
  data=result;
  loadedQuery=query;
  if (listOnly) refreshList();
  else render();
}
function applyQuery() {
  params=new URLSearchParams(location.search);
  scope=params.get('operacao') || '';
  page=1;
  if (reportQuery()===loadedQuery) {
    pending?.abort();
    render();
    return;
  }
  fetchData().catch(showError);
}
function showError(error) {
  if (error.name==='AbortError') return;
  content.innerHTML=`<p class="error" role="alert">${q(error.message || 'Erro ao abrir o painel.')}</p>`;
}
window.addEventListener('popstate',applyQuery);
async function save(path,record) {
  const res=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(record)});
  if (res.status===401) return location.assign('/entrar');
  const result=await res.json();
  if (!res.ok) throw new Error(result.erro);
  performanceQueries.clear();
  await fetchData();
  message('Alteração salva.');
}
content.addEventListener('change',event=>{
  const t=event.target;
  if (t.name==='periodo') for (const label of content.querySelectorAll('[data-custom]')) label.hidden=t.value!=='custom';
  if (t.dataset.column) {
    shown=t.checked?[...new Set([...shown,t.dataset.column])]:shown.filter(c=>c!==t.dataset.column);
    localStorage.setItem('painel-colunas',JSON.stringify(shown));
    refreshList(true);
    content.querySelector('[data-column='+t.dataset.column+']')?.focus();
  }
});
content.addEventListener('click',event=>{
  const t=event.target.closest('button');
  if (!t) return;
  if (t.dataset.sort) {
    direction=sortBy===t.dataset.sort?-direction:1;
    sortBy=t.dataset.sort;
    page=1;
    fetchData(true).then(()=>content.querySelector('[data-sort='+sortBy+']')?.focus()).catch(showError);
  }
  if (t.dataset.page) {
    page=Number(t.dataset.page);
    fetchData(true).then(()=>content.querySelector('#ad-list')?.scrollIntoView({block:'start'})).catch(showError);
  }
  if (t.id==='copy') {
    const result = (async ()=>{
      const r=await fetch('/api/painel?'+reportQuery()+'&lista=completa');
      if (!r.ok) throw new Error('Não foi possível carregar a lista para copiar.');
      const {ads}=await r.json();
      return ads.map(a=>`*${a.name.replaceAll('*','')}* · ${opName(a.operation)}
Vendas: ${human(a.sales)} | Faturamento: ${money(a.revenue)} | Gasto: ${money(a.spend)} | ROI: ${roi(a.roi)}
Hook: ${pct(a.hook)} | Body: ${pct(a.body)} | CTR: ${pct(a.ctr)}
Vídeo: ${human(a.video)}`).join('\n\n');
    })();
    if (typeof ClipboardItem==='function' && navigator.clipboard?.write) {
      navigator.clipboard.write([new ClipboardItem({'text/plain':result.then(text=>new Blob([text],{type:'text/plain'}))})])
        .then(()=>message('Copiado.')).catch(()=>message('Não foi possível copiar a lista.'));
    } else {
      result.then(copy).catch(err=>message(err.message));
    }
  }
  if (t.id==='copiar-reprovados') copyRejected();
  if (t.id==='copy-link') copy(t.dataset.value);
  if (t.dataset.mapping) {
    const row=JSON.parse(t.dataset.mapping), form=content.querySelector('#mapping');
    form.elements.tipo.value=row.kind;form.elements.codigo.value=row.code;form.elements.expert.value=row.expert;form.elements.operacao.value=row.operation;
    form.elements.codigo.focus();
  }
});
const saleSearch = new WeakMap();
content.addEventListener('input',event=>{
  const t=event.target;
  if (!t.hasAttribute('data-sale-search')) return;
  const form=t.form;
  const select=form.elements.anuncio;
  const term=t.value.trim();
  clearTimeout(saleSearch.get(t));
  if (term.length<2) return;
  saleSearch.set(t,setTimeout(async ()=>{
    try {
      const response=await fetch('/api/anuncios-busca?q='+encodeURIComponent(term));
      if (!response.ok) throw new Error('Não foi possível buscar os anúncios.');
      const rows=await response.json();
      if (t.value.trim()!==term) return;
      select.innerHTML=option('',rows.length?'Escolha o anúncio':'Nenhum anúncio encontrado','')+
        rows.map(row=>option(row.id,row.name+' · '+row.conta,'')).join('');
      if (rows.length===1) select.value=rows[0].id;
    } catch (error) { message(error.message); }
  },220));
});
content.addEventListener('submit',event=>{
  const form=event.target;
  event.preventDefault();
  const values=Object.fromEntries(new FormData(form));
  if (form.id==='reprovados-filters') {
    const next=new URLSearchParams(Object.entries(values).filter(([,value])=>value));
    history.pushState(null,'','/reprovados?'+next);
    applyQuery();
    return;
  }
  if (form.id==='filters') {
    if (values.periodo==='custom' && (!values.inicio || !values.fim || values.inicio>values.fim)) return message('Informe as duas datas na ordem correta.');
    if (values.periodo!=='custom') { delete values.inicio; delete values.fim; }
    const next=new URLSearchParams(Object.entries(values).filter(([,v])=>v));
    history.pushState(null,'',location.pathname+'?'+next);
    applyQuery();
  }
  if (form.dataset.adLinks) {
    const payload = {importadoId:form.dataset.adLinks};
    for (const name of ['facebook','video','destino']) {
      const input = form.elements.namedItem(name);
      if (input.value !== input.defaultValue) payload[name] = input.value.trim() || null;
    }
    if (Object.keys(payload).length===1) return message('Nenhum link foi alterado.');
    save('/api/links-anuncio',payload).catch(err=>message(err.message));
  }
  if (form.id==='mapping') save('/api/produto-oferta',{...values,remover:event.submitter?.name==='remover'}).catch(err=>message(err.message));
  if (form.dataset.sale) save('/api/vincular',{pedido:form.dataset.sale,cobranca:Number(form.dataset.charge),anuncio:values.anuncio}).catch(err=>message(err.message));
});
fetchData().catch(showError);
