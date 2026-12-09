-- UX17: apenas exibição pública; não muda os módulos operacionais nem os links existentes.
ALTER TABLE restaurants ADD COLUMN public_menu_mode TEXT NOT NULL DEFAULT 'AUTO'
 CHECK(public_menu_mode IN ('AUTO','EXTERNAL','NATIVE','BOTH','OFF'));
