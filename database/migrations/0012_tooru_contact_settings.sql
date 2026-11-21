-- Botão comercial opcional da TOORU, controlado apenas pelo Admin global (MFA).
-- É uma configuração única da plataforma: não pertence ao restaurante.
-- O link começa desativado para não criar destinos fictícios.
CREATE TABLE tooru_contact_settings(
 id INTEGER PRIMARY KEY CHECK(id=1),
 enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
 url TEXT NOT NULL DEFAULT '' CHECK(length(url)<=500),
 version INTEGER NOT NULL DEFAULT 1 CHECK(version>=1),
 updated_at TEXT NOT NULL,
 CHECK(enabled=0 OR length(url)>0)
);
INSERT INTO tooru_contact_settings(id,enabled,url,version,updated_at)
VALUES(1,0,'',1,strftime('%Y-%m-%dT%H:%M:%fZ','now'));
