ALTER TABLE status_historico ADD COLUMN IF NOT EXISTS reprovado_em TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS status_historico_reprovados ON status_historico(at,ad) WHERE status='reprovado';
