import driveCatalog from './drive-catalog.json' with { type:'json' };
import previewCatalog from './preview-catalog.json' with { type:'json' };
import { adOperation } from './operations.ts';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { normalize, recordStatus, touch, transaction, type Db } from './db.ts';

const source = resolve(import.meta.dirname,'../../ofertas');
const drive = (id: string) => 'https://drive.google.com/file/d/'+id+'/view';
const folder = (id: string) => 'https://drive.google.com/drive/folders/'+id;
const slug = (name: string) => normalize(name).replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const ca3 = '1569508104488260', ht = '2371988910274423', oh = '1448300670197941', black = '1792372489128437';
const aght = '1949681795745395', winner = '273520806573562', xico = '3986561548150297', johann = '934623822915153', fig = '1143713478591112';
const assets: Record<string,string[]> = {
  carlao:['2059136828033754','Carlão Silva · 183878161475545'],
  agatha:['1013921278438271','ASFIT · 807589872444894'],
  xicoria:['1615491870036862','thiagoxicoria · 111685531106760'],
  johann:['1205327582076797','113582877100249'],
  figurinhas:['2267522130783537','1340130092526782']
};
const names: Record<string,string> = { carlao:'Carlão',agatha:'Agatha',xicoria:'Xicória',johann:'Johann',luiza:'Luiza Mota',figurinhas:'Figurinhas' };
const identity = 'Integridade de anúncios';
const removed = 'Desk York removeu a parceria';

export async function seed(db: Db, force = false) {
  if (!force && await db.prepare("SELECT 1 FROM metadata WHERE key='importado-v4'").get()) return;
  const available = existsSync(resolve(source,'diario.md'));
  const read = (file: string) => readFileSync(resolve(source,file),'utf8');
  function config(file: string) {
    const input = read('scripts/'+file+'.cfg.js');
    return JSON.parse(input.slice(input.indexOf('=')+1).trim().replace(/;\s*(?:'ok'\s*;?)?$/,'').trim());
  }
  await transaction(db, async db => {
    let changes = 0;
    const insert = async (sql: string,...params: any[]) => { changes += (await db.prepare(sql).run(...params)).changes; };
    for (const [id,name] of Object.entries(names)) await insert('INSERT INTO expert VALUES (?,?) ON CONFLICT DO NOTHING',id,name);
    if (available) {
      // Contas reconciliadas com as observações mais recentes do diário.
      const accounts = [
        [ht,'HT 8547','Mariadelrosari','ativa',null,null,'carlao'],
        [ca3,'ca3 carlao','OH Lighting · 1539020260797162','desativada','2026-12-09',identity,'carlao'],
        [oh,'OH Lighting','OH Lighting · 1539020260797162','desativada','2026-12-10',identity,'carlao'],
        ['5591939037698536','5 AA','Desk York · 1369883736422337','sem acesso','2026-12-05',removed,'carlao'],
        ['1447395613546676','4 AA','Desk York · 1369883736422337','sem acesso','2026-12-05',removed,'carlao'],
        ['1065428289597999','ca5 carlao','OH Lighting · 1539020260797162','desativada','2026-11-28',null,'carlao'],
        [aght,'HT 8151','Mariadelrosari','ativa',null,null,'agatha','luiza'],
        [winner,'WinnerPlace','Desk York · 1369883736422337','sem acesso','2026-12-05',removed,'agatha'],
        ['1631804925408744','ca4 luiza mota','OH Lighting · 1539020260797162','desativada','2026-12-01',identity,'agatha'],
        [black,'CA01 black farm','Black Farm 5323 · 1719130256669373','desativada',null,null,'agatha'],
        ['2691140881305741','CA02 black farm','Black Farm 5323 · 1719130256669373','desativada',null,null],
        ['1862586901610249','CA03 black farm','Black Farm 5323 · 1719130256669373','desativada',null,null],
        [xico,'CA01 rockwell xico','Rockwell · 265964254737350','ativa',null,null,'xicoria'],
        ['4626562837667815','ca2 xico',null,'desativada',null,null,'xicoria'],
        ['284897189374265','CA - XICORIA | CONSUTORIA',null,'ativa',null,null,'xicoria'],
        [johann,'CA02 rockwell johann','Rockwell · 265964254737350','ativa',null,null,'johann'],
        ['1720741536246827','CA03 rockwell johann','Rockwell · 265964254737350','desativada',null,null,'johann'],
        ['211781977788568','Johann · Desk York','Desk York · 1369883736422337','desativada',null,null,'johann'],
        [fig,'CA03 katia USD','Katia Francisca Cabeleira do Amaral · 1780214186512382',null,null,null,'figurinhas'],
        ['917456567912151','CA01 katia','Katia Francisca Cabeleira do Amaral · 1780214186512382',null,null,null,'figurinhas'],
        ['2155700121719157','CA02 katia USD','Katia Francisca Cabeleira do Amaral · 1780214186512382',null,null,null,'figurinhas'],
        ['1009295706826112','Cervicala','Cervicala · 277618371575065','ativa',null,null]
      ];
      for (const [id,name,bm,status,fallen,reason,...experts] of accounts) {
        await insert('INSERT INTO conta VALUES (?,?,?,?,?,?) ON CONFLICT DO NOTHING',id,name,bm,status,fallen,reason);
        for (const expert of experts) {
          const [pixel,page] = assets[expert!] ?? [];
          const exact = [ca3,ht,oh,aght,winner,black,'1631804925408744',xico,johann,fig].includes(id!);
          await insert('INSERT INTO conta_expert VALUES (?,?,?,?) ON CONFLICT DO NOTHING',id,expert,exact ? pixel || null : null,exact ? page || null : null);
        }
      }
      async function batch(id: string, expert: string, account: string, day: string, name: string, count: number, origin: string|null = null, approved: number|null = null, rejected: number|null = null, running: number|null = null) {
        await insert('INSERT INTO leva VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING',id,expert,account,names[expert]+' · '+day.slice(8)+'/'+day.slice(5,7)+' · '+name,day,origin,count,approved,rejected,running);
        return {id,expert,account,day};
      }
      async function creative(expert: string, name: string, video: string|null = null, aliases: string[] = []) {
        const id = expert+'/'+slug(name);
        await insert('INSERT INTO criativo VALUES (?,?,?,?,?) ON CONFLICT DO NOTHING',id,expert,name,video,JSON.stringify(aliases));
        if (video) await insert('UPDATE criativo SET video=? WHERE id=? AND video IS NULL',video,id);
        return id;
      }
      async function ad(b: Awaited<ReturnType<typeof batch>>, name: string, options: {creativeName?:string,video?:string,status?:string,reason?:string,campaign?:string,link?:string,review?:string,meta?:string,destination?:string} = {}) {
        const cr = await creative(b.expert,options.creativeName || name,options.video);
        const id = 'importado/'+b.id+'/'+slug(name);
        const before = changes;
        await insert('INSERT INTO anuncio(id,name,creative,account,batch,campaign,day,link,source,operation,campaign_operation,meta,destination) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING',id,name,cr,b.account,b.id,options.campaign ?? null,b.day,options.link ?? null,'Diário e fichas de ofertas',adOperation(name,options.campaign,options.link),adOperation(name,options.campaign,options.link),options.meta ?? null,options.destination ?? null);
        if (options.status && changes > before) await recordStatus(db,id,options.status,options.reason,options.review || b.day);
      }
      const topDrive = read('carlao.md').split('## Drive dos vencedores')[1] || '';
      const topNames = [
        ['C3-H4 v3','C3-H4 v3','BOLO SEM FERMENTO C3-H4 v3'],
        ['C3-D2 v1','C3-D2 v1','BOLO SEM FERMENTO C3-D2 v1'],
        ['AD144 imagem','AD144'],
        ['1 - 7','"1 - 7"'],
        ['quanto voce cobra v2','quanto voce cobra V2','quanto voce cobra v2 adv'],
        ['React B1 V3','React B1 V3','REACT BONECA B1 V3']
      ];
      const topLine = read('diario.md').split('\n').find(line => line.includes('C3-H4 v3 723')) || '';
      for (const [name,label,...aliases] of topNames) {
        const file = topDrive.split(label+' `')[1]?.split('`')[0];
        const sales = topLine.split(name === '1 - 7' ? '"1 - 7" ' : name+' ')[1]?.match(/^\d+/)?.[0];
        const id = await creative('carlao',name,file ? drive(file) : null,aliases);
        if (sales) await insert('INSERT INTO vendas_utmify(creative,start_day,end_day,sales,revenue,source) VALUES (?,?,?,?,?,?) ON CONFLICT DO NOTHING',id,'2026-11-30','2026-12-10',Number(sales),null,'UTMify · pedro bala · Relatório de UTMs (diário)');
      }
      const ag = config('agatha-lote0512');
      const agBatch = await batch('agatha-0512','agatha',black,'2026-12-06','Lote 05.12',ag.length,'https://agatha-lote0512-previa.netlify.app');
      for (const v of ag) await ad(agBatch,'agatha - '+v.name,{creativeName:v.name,video:v.video});
      const local = config('carlao-aprovados-1012');
      const base = config('carlao-lote-0612');
      const light = config('carlao-aprovados-oh-1012');
      const localBatch = await batch('carlao-ca3-0912','carlao',ca3,'2026-12-09','Criativos aprovados',32,'https://edicao-criativos-tmo.netlify.app/?expert=carlao-personal',31,1);
      const htBatch = await batch('carlao-ht-0912','carlao',ht,'2026-12-09','31 testes',31,null,null,25,6);
      const oldBatch = await batch('carlao-ca3-0612','carlao',ca3,'2026-12-06','Prévias de 06.12',41,null,34,7);
      const lightBatch = await batch('carlao-oh-1012','carlao',oh,'2026-12-10','Versões base',22,'https://edicao-criativos-tmo.netlify.app/?expert=carlao-personal',1,1);
      const health = 'Saúde e bem-estar';
      const tactic = 'Figura pública/marca e tática enganosa';
      for (const v of base.items) {
        const rejected = /^(NJ-E.*v1|V1 · v[24]|FE-E.*v[124]|NE.*v4)/.test(v.name);
        await ad(oldBatch,v.name,{video:v.video,status:rejected ? 'reprovado' : 'aprovado',reason:rejected ? health : undefined,review:'2026-12-07'});
      }
      for (const v of local.items) {
        const rejected = /XCE.*notícia/.test(v.name);
        await ad(localBatch,v.name,{status:rejected ? 'reprovado' : 'aprovado'});
        if (rejected) continue;
        const running = /^(FGB|TME.*branca|AAE.*notícia)/.test(v.name);
        await ad(htBatch,v.name,{status:running ? 'rodando' : 'reprovado',reason:running ? undefined : /^TME.*notícia/.test(v.name) ? health : /^FGE/.test(v.name) ? 'Perda de peso não saudável' : tactic,review:'2026-12-10'});
      }
      for (const v of light.items) await ad(lightBatch,v.name,{status:v.name.startsWith('MXB') ? 'aprovado' : v.name.startsWith('BNS') ? 'reprovado' : 'em análise'});
      const copy = config('ht8151-agatha');
      const copied = await batch('agatha-ht-0812','agatha',aght,'2026-12-08','Cópia da Black Farm',19);
      for (const name of copy.names) {
        const reason = /BIO-3.*v3/.test(name) ? health : /BIO-2.*v3|P1.*v5/.test(name) ? tactic : undefined;
        const status = reason ? 'reprovado' : /h2_b3|VR2|L1/.test(name) ? 'pausado' : /VR3|BIO-3.*v5|c1_r2/.test(name) ? 'rodando' : undefined;
        await ad(copied,name,{status,reason,review:reason ? '2026-12-09' : '2026-12-08'});
      }
      const medo = await batch('agatha-medo2','agatha',aght,'2026-12-09','MEDO2',2,null,null,1);
      await ad(medo,'agatha - MEDO2 · v1 headline 1',{status:'em análise'});
      await ad(medo,'agatha - MEDO2 · v1 headline 2',{status:'reprovado'});
      const x = await batch('xico-1012','xicoria',xico,'2026-12-10','C244 e C276',2,null,null,1,1);
      await ad(x,'C244 - vsl',{status:'reprovado',campaign:'120249737291690157',destination:'https://manual-xicoria.netlify.app/'});
      await ad(x,'C276 v4 - vsl',{status:'rodando',campaign:'120249730810590157',video:'https://c276-xicoria-previa.netlify.app/c276-v4.mp4',destination:'https://manual-xicoria.netlify.app/'});
      await batch('johann-1012','johann',johann,'2026-12-10','Ads 07.12',17);
      const older = await batch('johann-0512','johann',johann,'2026-12-05','RM2 e CTV',19);
      await ad(older,'Novo anúncio de Vendas',{creativeName:'ZAP SONORO figurinhas',status:'pausado',campaign:'RM2 V4 G1'});
      const figBatch = await batch('figurinhas-0412','figurinhas',fig,'2026-12-04','C1, C2 e C3',30);
      for (const [i,campaign] of ['120252792217960251','120252792230790251','120252792242290251'].entries()) {
        for (let number = 1; number <= 10; number++) {
          const code = 'U'+String(number).padStart(2,'0');
          await ad(figBatch,code+' · C'+(i+1),{creativeName:code,campaign});
        }
      }
      const carlaoNew = await batch('carlao-ht-1012','carlao',ht,'2026-12-10','Drive 09.12 e outras pastas',24);
      for (const title of ['Esse Mini Querido','A Magrela','UGC Cozinha Queria ter descoberto','Não exagerem SR-B Thuany','ML2 Provar Roupa','Camada por dentro A2 Giulia']) {
        for (let v = 1; v <= 4; v++) await ad(carlaoNew,title+' v'+v);
      }
      await batch('carlao-0404','carlao',ca3,'2026-12-04','Duetos e Canetinha',16,folder('1TI8-i6SRv25hRTYg-C7WhqcUpgvVIYz7'));
      await batch('carlao-drive-0512','carlao',ca3,'2026-12-05','Três Amigas e Verbaliza a Descrença',8,folder('1oxEdaoIQUhoigDa8FO-sR-xgbWG1KIrj'));
      await batch('carlao-drive-0212','carlao',ca3,'2026-12-02','Passo Um, Bolo e Três Sinais',9,folder('1RQ1dUJXDP5gNa_lixlnteMfQVgH81_zz'),null,null,9);
      await batch('agatha-ca4-0112','agatha','1631804925408744','2026-12-01','Primeira leva',27,folder('1Oosq5qV5YvSl9SQ2X6XtVRmsDuMlvdTa'),null,23);
      await batch('agatha-winner-0112','agatha',winner,'2026-12-01','Primeira leva',27,folder('1Oosq5qV5YvSl9SQ2X6XtVRmsDuMlvdTa'),null,18);
      const resubida = await batch('carlao-ht-resubida-0912','carlao',ht,'2026-12-09','Resubida',16,null,11,5);
      const originals = [
        ['O Passo Um','O Passo Um v1','10Lzo0no6u1JCuO95rulV1Ojr2mlP9Chf'],
        ['O Passo Um dólar','O Passo Um v1','10Lzo0no6u1JCuO95rulV1Ojr2mlP9Chf'],
        ['CTV Em que ordem','CTV Em que ordem','1sGns_sYsOkoXq-dJjDP5_uhXsdqIST5N'],
        ['thuany culote ml1','thuany culote ml1','1iskg74hRULRZgvPS9ANZMt6zGiCB1AVR'],
        ['nicole meu bumbum','nicole meu bumbum',null]
      ] as const;
      for (const [name,creativeName,file] of originals) await ad(resubida,name,{creativeName,video:file ? drive(file) : undefined,status:'reprovado'});
      const dolar = await batch('carlao-ht-bidcap-0912','carlao',ht,'2026-12-09','BIDCAP 9 DÓLAR / MUNDO',44,null,null,35);
      await ad(dolar,'ta liberando o metodo v3',{campaign:'BIDCAP 9 MUNDO',video:drive('1ABvcX9cVc_8Ss94Q5JcNdBxCUDa7u3ZV'),status:'reprovado',reason:tactic});
      await batch('carlao-ht-bidcap11-0912','carlao',ht,'2026-12-09','BIDCAP 11 DÓLAR',19,null,null,19);
      const johannEarlier = await batch('johann-ca03-3011','johann','1720741536246827','2026-11-30','Shape alugado e resubidas',17);
      await ad(johannEarlier,'C02 · Caixinha término',{link:'https://www.instagram.com/p/Df7rmbfAgzR/'});
      await ad(johannEarlier,'R12 · r12-dia2-quadro-v1',{link:'https://www.instagram.com/p/DgCH2iBAqO6/'});
      await ad(johannEarlier,'r14');
      await ad(johannEarlier,'T01');
      await ad(johannEarlier,'RM1');
      await ad(johannEarlier,'jorlam');
      await ad(johannEarlier,'cariane');
      await ad(johannEarlier,'Brandão');
      for (const name of ['ad1_ v3','A11','A15','AD5 lombar v1','V1 EDITADO','CTV 2 TESTE','A13','LUIZA H3','ad1_ v2','AD10']) await creative('luiza',name);
      for (const name of ['C120 TAKE B','1','XICORIA C197 VSL C','C108 TAKE A','c145 PV','C152 PV','c239','CTV c193','c247']) await creative('xicoria',name);
      for (const [creativeName,video] of [
        ['C3-D2 v2','1iUpDf8foTRSoTZd5f9m4OGugAGlxpKA3'],
        ['ugc eu fazia agachamento','1CnParVimC7Fy73VrgRLvQOfvWPU4XxT4'],
        ['CTV Abdutora v1','1UQ-PeJhf-iNNWrIOvPIJy6otpR7LY70o'],
        ['CTV Abdutora v2','1T64pR9Pb_Dj1QMytMXUARn40aH7qNRzQ'],
        ['ML3 Avaliação 1','19onBIsMbJO_R5EKFKhZoZVjzv__VjPOV'],
        ['NAVIO DA FACUL','1VxZ1-pLbcS7sPTgSkdcli1Enqowr4G-9'],
        ['desisti v4','1IHxT5sLCOyNH_yV3bzk7y-NBM4uyTnQM'],
        ['ML24 thuany 1080p','17kxmchnVEeb9g-wrJrUsZwCNX5XIaatY']
      ]) {
        await creative('carlao',creativeName,drive(video));
      }
      for (const entry of driveCatalog) {
        const b = await batch(entry.id,'carlao',ca3,entry.day,entry.name,entry.items.length,folder(entry.folder),
          entry.status==='aprovado' ? entry.items.length : null,null,entry.status==='rodando' ? entry.items.length : null);
        for (const item of entry.items) {
          const matching = await db.prepare("SELECT name FROM criativo WHERE expert='carlao' AND video=?").get(item.video);
          await ad(b,item.name,{creativeName:matching?.name,video:item.video,status:entry.status ?? undefined});
        }
      }
      const earlyPreview = await batch('carlao-previas-0312','carlao',ca3,'2026-12-03','Prévia e corrigidos',101,'https://carlao-lote-previa.netlify.app/',65,4);
      const latePreview = await batch('carlao-previas-0412','carlao',ca3,'2026-12-04','Versões restantes da prévia',15,'https://carlao-lote-previa.netlify.app/');
      for (const item of previewCatalog.early) {
        const rejected = (item.code==='DDE' && item.version<=3) || (item.code==='QBE' && item.version===3);
        await ad(earlyPreview,item.name,{video:item.video || undefined,status:rejected ? 'reprovado' : undefined});
      }
      for (const item of previewCatalog.late) await ad(latePreview,item.name,{video:item.video || undefined});
      for (const item of previewCatalog.fixes.filter(v=>v.name.endsWith(' meta') && !v.name.endsWith(' limpa meta'))) {
        await ad(earlyPreview,item.name+' (corrigido meta)',{video:item.video || undefined});
      }
      const winnerFixes = [
        ['Quanto voce cobra','120252759838600156','reprovado'],
        ['Bolo sem fermento','120252759840850156','reprovado'],
        ['React Boneca','120252759842570156','aprovado'],
        ['UGC eu fazia agachamento','120252759843850156','aprovado'],
        ['Thuany culote','120252759846120156','reprovado']
      ] as const;
      const winners = await batch('carlao-5-limpos-1012','carlao',ht,'2026-12-10','5 vencedores limpos',5,'https://carlao-lote-previa.netlify.app/meta/',2,3);
      for (const [prefix,meta,status] of winnerFixes) {
        const item = previewCatalog.fixes.find(v=>v.name.toLowerCase().startsWith(prefix.toLowerCase()));
        if (item) await ad(winners,item.name.replace(' limpa meta',' · limpa meta'),{video:item.video || undefined,meta,status,review:'2026-12-11T04:40:00Z'});
      }
      for (const [round,path,day,approved,rejected] of [
        [2,'meta','2026-12-04',['h1_b3_r2_1','h2_b1_r2_1'],['c1_r2_1','h1_c4_r2_1','h2_c3_r2_1','h2_c4_r2_1','h1_d1_r2','h2_d1_r2','h1_d2_r2','h2_d2_r2']],
        [3,'meta2','2026-12-05',['c1_r2_1','h2_c3_r2_1'],['h1_c4_r2_1','h2_c4_r2_1','h1_d1_r2','h2_d1_r2','h1_d2_r2','h2_d2_r2']]
      ] as const) {
        const origin = 'https://previa-agatha-minivsl1.netlify.app/'+path+'/';
        const corrected = await batch('agatha-winner-corrigidos-'+round,'agatha',winner,day,'Corrigidos · rodada '+round,
          approved.length+rejected.length,origin,approved.length,rejected.length);
        for (const [codes,status] of [[approved,'aprovado'],[rejected,'reprovado']] as const) {
          for (const code of codes) await ad(corrected,'agatha - '+code+' (corrigido meta '+round+')',
            {video:origin+code+'-'+path+'.mp4',status,reason:status==='reprovado' ? tactic : undefined});
        }
      }
      for (const name of copy.names) {
        const exact = ag.find((item: {name:string})=>'agatha - '+item.name===name);
        const verified = exact?.video || (name==='agatha - c1_r2_1 (corrigido meta 3)' ? 'https://previa-agatha-minivsl1.netlify.app/meta2/c1_r2_1-meta2.mp4' : null);
        if (verified) await insert('UPDATE criativo SET video=? WHERE video IS NULL AND id=(SELECT creative FROM anuncio WHERE id=?)',
          verified,'importado/'+copied.id+'/'+slug(name));
      }
      const daily = read('diario.md');
      if (daily.includes('carlao-aprovados-ht-1112.cfg.js') && existsSync(resolve(source,'scripts/carlao-aprovados-ht-1112.cfg.js'))) {
        const cfg = config('carlao-aprovados-ht-1112');
        const group = await batch('carlao-ht-1112','carlao',ht,'2026-12-11','12 da página de edição',12,'https://edicao-criativos-tmo.netlify.app/?expert=carlao-personal',null,12);
        for (const item of cfg.items) await ad(group,item.name,{status:'reprovado',reason:/^(ASE|DDE) ·/.test(item.name) ? health : tactic,
          review:'2026-12-11T04:50:00Z',destination:cfg.link});
      }
      if (daily.includes('UGC Cozinha Queria ter descoberto v4')) {
        const group = await db.prepare("SELECT id,name FROM anuncio WHERE batch='carlao-ht-1012' AND source='Diário e fichas de ofertas'").all();
        for (const item of group) await recordStatus(db,item.id,item.name==='UGC Cozinha Queria ter descoberto v4' ? 'reprovado' : 'aprovado','','2026-12-10T22:10:00Z');
        await insert("UPDATE leva SET approved=COALESCE(approved,23),rejected=COALESCE(rejected,1) WHERE id='carlao-ht-1012' AND (approved IS NULL OR rejected IS NULL)");
      }
      if (daily.includes('Johann CA02: 5 ok/12 reprovados')) {
        await insert("UPDATE leva SET approved=COALESCE(approved,5),rejected=COALESCE(rejected,12) WHERE id='johann-1012' AND (approved IS NULL OR rejected IS NULL)");
      }
      for (const name of ['C244 - vsl','C276 v4 - vsl']) {
        await insert("UPDATE anuncio SET destination=? WHERE batch='xico-1012' AND name=? AND destination IS NULL",'https://manual-xicoria.netlify.app/',name);
      }
      await insert("INSERT INTO metadata VALUES ('importado-v4','1') ON CONFLICT DO NOTHING");
    }
    if (changes) await touch(db);
  });
}
