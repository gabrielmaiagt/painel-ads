CREATE TABLE IF NOT EXISTS expert(id TEXT PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS conta(id TEXT PRIMARY KEY, name TEXT NOT NULL, bm TEXT, status TEXT, fallen TEXT, reason TEXT);
CREATE TABLE IF NOT EXISTS conta_expert(account TEXT REFERENCES conta(id), expert TEXT REFERENCES expert(id), pixel TEXT, page TEXT, PRIMARY KEY(account,expert));
CREATE TABLE IF NOT EXISTS criativo(id TEXT PRIMARY KEY, expert TEXT NOT NULL REFERENCES expert(id), name TEXT NOT NULL, video TEXT, aliases TEXT NOT NULL DEFAULT '[]');
CREATE TABLE IF NOT EXISTS leva(id TEXT PRIMARY KEY, expert TEXT NOT NULL REFERENCES expert(id), account TEXT NOT NULL REFERENCES conta(id), name TEXT NOT NULL, day TEXT NOT NULL, origin TEXT, reported INTEGER, approved INTEGER, rejected INTEGER, running INTEGER);
CREATE TABLE IF NOT EXISTS anuncio(id TEXT PRIMARY KEY, meta TEXT UNIQUE, operation TEXT, campaign_operation TEXT, name TEXT NOT NULL, creative TEXT NOT NULL REFERENCES criativo(id), account TEXT NOT NULL REFERENCES conta(id), batch TEXT REFERENCES leva(id), campaign TEXT, day TEXT, status TEXT, reason TEXT, link TEXT, source TEXT);
CREATE TABLE IF NOT EXISTS status_historico(ad TEXT REFERENCES anuncio(id), at TEXT NOT NULL, status TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '', PRIMARY KEY(ad,at,status,reason));
CREATE TABLE IF NOT EXISTS metrica_diaria(ad TEXT REFERENCES anuncio(id), day TEXT NOT NULL, spend DOUBLE PRECISION, currency TEXT, fx DOUBLE PRECISION, impressions INTEGER, views3 INTEGER, views75 INTEGER, clicks INTEGER, source TEXT NOT NULL, PRIMARY KEY(ad,day));
CREATE TABLE IF NOT EXISTS venda(gateway TEXT, order_id TEXT, charge INTEGER, ad TEXT REFERENCES anuncio(id), manual INTEGER DEFAULT 0, product TEXT, product_keys TEXT, expert TEXT REFERENCES expert(id), operation TEXT, amount DOUBLE PRECISION, currency TEXT, fx DOUBLE PRECISION, status TEXT NOT NULL, day TEXT, event_at TEXT NOT NULL, utm TEXT NOT NULL, PRIMARY KEY(gateway,order_id,charge));
CREATE TABLE IF NOT EXISTS vendas_utmify(creative TEXT REFERENCES criativo(id), start_day TEXT, end_day TEXT, sales INTEGER NOT NULL, revenue DOUBLE PRECISION, source TEXT NOT NULL, operation TEXT NOT NULL DEFAULT '', PRIMARY KEY(creative,start_day,end_day,operation));
CREATE TABLE IF NOT EXISTS metadata(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS venda_ad_day ON venda(ad,day);
CREATE INDEX IF NOT EXISTS anuncio_creative ON anuncio(creative);
CREATE TABLE IF NOT EXISTS produto_oferta(kind TEXT, code TEXT, expert TEXT NOT NULL REFERENCES expert(id), operation TEXT NOT NULL CHECK(operation IN ('BR','Dólar')), PRIMARY KEY(kind,code));
CREATE TABLE IF NOT EXISTS cotacao(day TEXT, currency TEXT, fx DOUBLE PRECISION NOT NULL CHECK(fx>0), source TEXT NOT NULL, PRIMARY KEY(day,currency));
CREATE TABLE IF NOT EXISTS login_limit(id TEXT PRIMARY KEY, window_start BIGINT NOT NULL, attempts INTEGER NOT NULL);

