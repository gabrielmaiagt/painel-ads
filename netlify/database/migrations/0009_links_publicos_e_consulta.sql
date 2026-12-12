ALTER TABLE anuncio ADD COLUMN IF NOT EXISTS facebook_link TEXT;
ALTER TABLE anuncio ADD COLUMN IF NOT EXISTS destination TEXT;
CREATE INDEX IF NOT EXISTS metrica_diaria_data_anuncio ON metrica_diaria(day,ad);
