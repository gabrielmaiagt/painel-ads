INSERT INTO expert(id,name) VALUES
('carlao','Carlão'),('agatha','Agatha'),('xicoria','Xicória'),('johann','Johann'),('luiza','Luiza Mota'),('figurinhas','Figurinhas')
ON CONFLICT DO NOTHING;

INSERT INTO produto_oferta(kind,code,expert,operation) VALUES
('nome','BRL|App do Paizão','carlao','BR'),
('nome','BRL|Receitinhas Fit do Paizão','carlao','BR'),
('nome','USD|App do Paizão | USD','carlao','Dólar'),
('nome','USD|Receitinhas Fit do Paizão | USD','carlao','Dólar'),
('nome','BRL|ASFIT Embaixadora','agatha','BR'),
('nome','BRL|Asfit - Além do shape','agatha','BR'),
('nome','USD|ASFIT Embaixadora | USD','agatha','Dólar'),
('nome','USD|Asfit - Além do shape | USD','agatha','Dólar'),
('nome','USD|Asfit - Além do shape','agatha','Dólar'),
('nome','BRL|Manual do Hormônio | Xicória | LT','xicoria','BR'),
('nome','BRL|Xicoria Team | Consultoria Esportiva','xicoria','BR'),
('nome','BRL|Xicoria Team','xicoria','BR'),
('nome','USD|Manual do Hormônio | Xicória | LT | USD','xicoria','Dólar'),
('nome','USD|Xicoria Team | Consultoria Esportiva | USD','xicoria','Dólar'),
('nome','BRL|MÉTODO +5 - JOHANN SCHATZ - APP','johann','BR'),
('nome','BRL|Xo Pança Furacão','luiza','BR')
ON CONFLICT DO NOTHING;
