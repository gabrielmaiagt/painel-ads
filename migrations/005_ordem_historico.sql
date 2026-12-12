ALTER TABLE status_historico ADD COLUMN seq BIGSERIAL;
CREATE INDEX status_historico_ad_ordem ON status_historico(ad,at DESC,seq DESC);
