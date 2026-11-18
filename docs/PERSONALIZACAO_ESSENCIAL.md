# Cadastro e identidade do estabelecimento — Essencial + capa

## Escopo implementado

- Nome público e identificador exclusivo no cadastro; fuso horário configurável.
- Novo estabelecimento criado suspenso, aguardando preparação.
- Logo, imagem de capa e cardápio por URLs HTTPS (sem upload/R2 neste pacote).
- Cores principal e de apoio por HEX, verificadas para contraste mínimo 4,5:1 (principal contra branco; apoio contra texto escuro).
- Mensagem de boas-vindas editável, até 120 caracteres.
- Pré-visualização do atendimento ao cliente, sem abrir sessão ou produzir chamados.
- Configuração de mesas, tags NFC permanentes e credencial operacional existente.
- Ativação após credencial, uma mesa ativa e uma tag ativa; a API também valida estes requisitos.
- API pública retorna somente dados de apresentação necessários, sem informações administrativas.
- Alteração de fuso rejeitada após existirem chamados para preservar a política de retenção mensal.

## Custo e arquitetura

Uma configuração por restaurante no D1; CSS custom properties renderizadas no navegador.
Sem recursos dinâmicos exclusivos por restaurante. Imagens remotas hospedadas em CDN HTTPS, idealmente sob controle da TOORU, sem proxy da API.
Não foi integrado upload de arquivos: esta integração requer escolha posterior de armazenamento, política de conteúdo e autenticação de upload.

## Testes e limites

- `node --experimental-strip-types --test services/api/test/*.test.ts`
- `python services/api/test/branding_schema_test.py`
- `npm run typecheck && npm run build -w apps/web` no CI GitHub.
- Homologação Cloudflare, testes NFC iOS/Android e carregamento real das URLs de imagens pendentes.
- Novas tags continuam dependentes de domínio canônico HTTPS permanente, configurado antes de gravar tags físicas.
