-- Identidade por estabelecimento; preserva URLs NFC e dados existentes.
ALTER TABLE restaurants ADD COLUMN cover_url TEXT;
ALTER TABLE restaurants ADD COLUMN primary_color TEXT NOT NULL DEFAULT '#8B0F14';
ALTER TABLE restaurants ADD COLUMN accent_color TEXT NOT NULL DEFAULT '#F4EDE4';
ALTER TABLE restaurants ADD COLUMN welcome_message TEXT NOT NULL DEFAULT 'Como podemos ajudar?';
