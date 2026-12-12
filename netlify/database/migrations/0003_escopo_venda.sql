ALTER TABLE venda ADD COLUMN outside INTEGER NOT NULL DEFAULT 0;
CREATE INDEX venda_day ON venda(day);
CREATE INDEX venda_expert_operation ON venda(expert,operation);
