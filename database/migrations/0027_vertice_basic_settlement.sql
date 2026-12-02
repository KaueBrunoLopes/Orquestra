-- P7: distingue encerramento básico sem rateio de fechamento financeiro Gestão.
-- Nenhuma escrita remota antes do gate D1.
ALTER TABLE vertice_financial_closures ADD COLUMN settlement_mode TEXT NOT NULL DEFAULT 'SPLIT'
 CHECK(settlement_mode IN ('SPLIT','SINGLE') AND (settlement_mode<>'SINGLE' OR participants=1));
