ALTER TABLE venda ADD COLUMN business TEXT;
INSERT INTO produto_oferta VALUES
('nome','BRL|Telemedicina','xicoria','BR'),
('nome','USD|Telemedicina | USD','xicoria','Dólar')
ON CONFLICT DO NOTHING;
