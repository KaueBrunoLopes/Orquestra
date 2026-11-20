-- Etapa 3.7-A2: texto de apoio do atendimento NFC, independente do título.
-- Coluna aditiva: não modifica tags, sessões, mesas ou URLs NFC existentes.
ALTER TABLE restaurants ADD COLUMN welcome_subtitle TEXT NOT NULL
 DEFAULT 'Acesse nosso cardápio, chame o garçom ou peça a conta com facilidade.';
