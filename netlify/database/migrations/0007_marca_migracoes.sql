CREATE TABLE IF NOT EXISTS schema_migration (filename TEXT PRIMARY KEY);
INSERT INTO schema_migration VALUES ('001_inicial.sql') ON CONFLICT DO NOTHING;
INSERT INTO schema_migration VALUES ('002_produtos_kirvano.sql') ON CONFLICT DO NOTHING;
INSERT INTO schema_migration VALUES ('003_escopo_venda.sql') ON CONFLICT DO NOTHING;
INSERT INTO schema_migration VALUES ('004_negocios_kirvano.sql') ON CONFLICT DO NOTHING;
INSERT INTO schema_migration VALUES ('005_ordem_historico.sql') ON CONFLICT DO NOTHING;
INSERT INTO schema_migration VALUES ('006_links_importados.sql') ON CONFLICT DO NOTHING;
