# Frio Painel

Painel web profissional para gerenciamento do **Frio Bot** (Discord).
Interface SaaS, autenticação por e-mail/senha, contas criadas automaticamente como membro (a staff promove a cliente), multi-servidor e integração direta com o bot.

---

## Sumário

- [Visão Geral](#visão-geral)
- [Requisitos](#requisitos)
- [Instalação](#instalação)
- [Configuração (.env)](#configuração-env)
- [Banco de Dados](#banco-de-dados)
- [Execução local](#execução-local)
- [Produção](#produção)
- [Integração com o Bot](#integração-com-o-bot)
- [Rotas do Painel](#rotas-do-painel)
- [Segurança](#segurança)
- [Estrutura de pastas](#estrutura-de-pastas)

---

## Visão Geral

O Frio Painel é o painel oficial do bot Discord **FrioBot**. Ele permite:

- **Clientes** gerenciarem os próprios servidores (tickets, apostas, loja, streamers);
- **Staff** administrar keys, planos, usuários e financeiro;
- **Dev** ter visão global: todos os bots, servidores, keys, auditoria, kill switch e manutenção.

Página pública (`/`) explica o produto antes do login. Após autenticar, o usuário acessa `/app`.

---

## Requisitos

- **Node.js 22.x** (o `package.json` força `engines.node = 22.x`)
- **npm 10+**
- Conta no **Supabase** (banco de dados + autenticação)
- (Opcional) **Bot Discord** já rodando com o `PANEL_API_TOKEN`

---

## Instalação

```bash
# 1. Clone o projeto
git clone https://github.com/seu-usuario/frio-painel.git
cd frio-panel

# 2. Instale as dependências
npm install

# 3. Copie o .env.example
cp .env.example .env

# 4. Edite o .env com suas credenciais (veja seção Configuração)
```

---

## Configuração (.env)

O painel lê as seguintes variáveis. **Todas as chaves abaixo são obrigatórias**, exceto as marcadas como opcionais.

```env
NODE_ENV=production
PORT=10000
PANEL_URL=https://painel.seudominio.com

# Supabase (obrigatórias)
SUPABASE_URL=https://xxxxxxxxxxxx.supabase.co
SUPABASE_ANON_KEY=eyJhbGciOi...
SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOi...

# Integração com o bot
PANEL_API_TOKEN=<token de 32+ caracteres>

# Discord (opcional, mas recomendado)
DISCORD_TOKEN=<bot token>
DISCORD_CLIENT_ID=<application id>
DISCORD_CLIENT_SECRET=<oauth secret>
```

**Onde obter cada valor:**

- **Supabase URL / Anon / Service Role** → painel do Supabase → *Settings → API*.
- **PANEL_API_TOKEN** → gere com `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` e use **o mesmo** no bot.
- **Discord Token / Client ID / Secret** → [Discord Developer Portal](https://discord.com/developers/applications) → sua aplicação → *Bot* / *OAuth2*.

---

## Banco de Dados

O painel usa as mesmas tabelas do bot. Ele **não cria o schema** — apenas consome.

### Tabelas usadas pelo painel

| Tabela | Função |
|---|---|
| `panel_admins` | Usuários do painel (role, plan, discord_id, ativo, banned) |
| `premium_keys` | Keys geradas e enviadas |
| `premium_redemptions` | Histórico de resgates |
| `bot_guilds` | Servidores onde o bot está |
| `user_guilds` | Associação usuário ↔ servidor Discord |
| `active_sessions` | Sessões de login ativas |
| `site_notifications` | Notificações in-app |
| `site_audit_log` | Auditoria de ações |
| `kill_switch` | Estado do kill switch global |
| `maintenance_mode` | Estado da manutenção global |
| `force_premium` | Premium forçado manualmente |
| `bot_meta` | Metadados (sync, last update) |
| `guild_update_log` | Controle de broadcast de updates |
| `verifications` | Tokens OAuth do Discord |

### Migration necessária (se ainda não rodou)

Se `panel_admins` não tiver as colunas de confirmação/reset, rode no SQL Editor do Supabase:

```sql
ALTER TABLE panel_admins
  ADD COLUMN IF NOT EXISTS email_confirmed BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS confirm_token TEXT,
  ADD COLUMN IF NOT EXISTS confirm_expires TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reset_token TEXT,
  ADD COLUMN IF NOT EXISTS reset_expires TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS banned BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_owner BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS pode_gerar_keys BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS assigned_guilds JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS approved_by TEXT;

CREATE INDEX IF NOT EXISTS idx_panel_admins_email ON panel_admins (email);
CREATE INDEX IF NOT EXISTS idx_panel_admins_discord_id ON panel_admins (discord_id);
CREATE INDEX IF NOT EXISTS idx_panel_admins_role ON panel_admins (role);
CREATE INDEX IF NOT EXISTS idx_audit_created_at ON site_audit_log (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON active_sessions (token_hash);
CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON active_sessions (user_id);
```

Também é preciso ter um **primeiro DEV** no banco. Se o banco estiver vazio:

```sql
-- Substitua os valores pelos seus
INSERT INTO panel_admins (user_id, email, nome, role, plan, ativo, is_owner, email_confirmed)
VALUES (
  '<uuid do usuário no Supabase Auth>',
  'seu@email.com',
  'Seu Nome',
  'dev',
  'unlimited',
  true,
  true,
  true
);
```

O `user_id` deve corresponder ao `id` do usuário criado em **Authentication → Users** no Supabase.

---

## Execução local

```bash
# Produção
npm start

# Desenvolvimento (logs mais verbosos)
npm run dev
```

Acesse:
- Landing → http://localhost:10000/
- Login → http://localhost:10000/login
- Painel → http://localhost:10000/app

---

## Produção

### Deploy no Render (recomendado)

1. Crie um **Web Service** apontando para o repositório.
2. **Build Command**: `npm install`
3. **Start Command**: `npm start`
4. **Environment**: cole todas as variáveis do `.env` na seção *Environment Variables*.
5. **Health Check Path**: `/health`
6. Ative **Auto-Deploy** se quiser.

### Deploy via Docker (opcional)

`Dockerfile` mínimo:

```dockerfile
FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
ENV NODE_ENV=production
EXPOSE 10000
CMD ["node", "server.js"]
```

### Variáveis de produção

- `NODE_ENV=production` — ativa HSTS, cookies `secure`, esconde stack traces.
- `PANEL_URL=https://seu-dominio.com` — usada nos links de confirmação/reset.
- `RENDER_EXTERNAL_HOSTNAME` — o Render injeta automaticamente; `baseUrl()` já a usa.

---

## Integração com o Bot

```
Frontend (browser)
      │
      ▼  fetch /api/*
┌───────────────────┐
│  Painel (Express)  │  ──► Supabase (banco, auth)
└───────────────────┘
      │
      ▼  Bearer PANEL_API_TOKEN
┌───────────────────┐
│  Bot (Express)     │  ──► Discord API
└───────────────────┘
```

O **navegador nunca fala com o bot diretamente**. Toda comunicação passa pelo painel, que valida sessão, role e permissão do usuário antes de repassar.

O **token compartilhado** (`PANEL_API_TOKEN`) garante que só o painel consiga chamar endpoints `/api/bot/*` do bot.

### Testar a integração

```bash
curl -H "Authorization: Bearer $PANEL_API_TOKEN" https://URL-DO-BOT/api/bot/health
```

Resposta `{ "ok": true, ... }` = funcionando.

---

## Rotas do Painel

### Públicas (HTML)

| Rota | Descrição |
|---|---|
| `/` | Landing page |
| `/login` | Login |
| `/register` | Cadastro |
| `/terms` | Termos de Uso |
| `/privacy` | Política de Privacidade |
| `/robots.txt` | robots |
| `/sitemap.xml` | sitemap |

### Autenticadas (HTML SPA)

| Rota | Descrição |
|---|---|
| `/app` | Painel (SPA) |

### API (JSON)

| Método | Rota | Acesso |
|---|---|---|
| POST | `/api/auth/login` | público |
| POST | `/api/auth/logout` | autenticado |
| GET | `/api/auth/me` | autenticado |
| POST | `/api/auth/register` | público |
| POST | `/api/auth/forgot` | público |
| POST | `/api/auth/update-password` | público (com token) |
| GET | `/api/dashboard/*` | staff |
| GET | `/api/me/*` | autenticado |
| GET/POST/DELETE | `/api/keys/*` | staff/dev |
| GET/POST/PATCH/DELETE | `/api/dev/*` | dev |
| GET | `/api/admin/*` | admin |
| GET/PATCH/POST | `/api/notifications/*` | autenticado |
| GET | `/health` | público |

---

## Segurança

- **Autenticação por e-mail/senha** (Supabase Auth) **ou por Discord** (OAuth2, escopos `identify guilds.join`, integrado à tabela `verifications` do bot).
- **Aprovação manual** obrigatória — contas nascem com `role = 'pending'` e `ativo = false`.
- **Sessões**: cookie httpOnly, secure em produção, expiração de 7 dias (30 se "lembrar").
- **CSRF**: header `x-csrf-token` obrigatório em POST/PATCH/PUT/DELETE.
- **Rate limiting** em login, registro, reset, geração de keys, auditoria.
- **CSP** restritiva (permite só unpkg, jsdelivr e Google Fonts).
- **Auditoria completa**: toda ação registrada com IP, browser, OS, device, país.
- **Kill switch** e **manutenção global** controláveis pelo dev.
- **Sem secrets no frontend** — `.env` só no backend.
- **Sem stack traces** para o usuário final em produção.

---

## Estrutura de pastas

```
frio-panel/
├── server.js              # Express + rotas + segurança
├── package.json
├── package-lock.json
├── .env.example
├── .gitignore
├── README.md
└── public/
    ├── index.html         # Landing
    ├── login.html
    ├── register.html
    ├── terms.html
    ├── privacy.html
    ├── app.html           # SPA do painel
    ├── confirm.html
    ├── reset.html
    └── assets/
        ├── logo.png
        ├── landing.css
        ├── auth.css
        ├── legal.css
        ├── app.css
        └── app.js
```

---

## Licença

MIT — veja `LICENSE`.


## Atualização visual 6.1.0

Esta versão reorganiza a página inicial com atalhos de recursos, apresentação dos tiers Basic/Premium/Ultra/Unlimited, FAQ e layout responsivo. A seção dedicada a segurança foi retirada da Home conforme solicitado. As telas autenticadas, endpoints e regras de autorização do backend foram mantidos sem alterações intencionais.

**Deploy:** use a pasta `Painel` como raiz do serviço Node.js e `npm start` como comando de inicialização. Os arquivos web estão com extensões reais (`.html`, `.css` e `package.json`) para corresponder aos caminhos utilizados pelo Express. Configure as variáveis do ambiente conforme `.env.example`; não publique o arquivo `.env` com segredos.


## Atualização 6.2.0 — correções e otimizações

**Bugs corrigidos**
- Sessão caía após ~1h (o token do Supabase expira, mas o cookie durava 7/30 dias). Agora há renovação automática (cookie `sb_refresh`).
- Cookie CSRF expirava em 7 dias mesmo com "lembrar" (30 dias): depois disso nenhum botão de salvar funcionava.
- "Encerrar sessão" não derrubava o outro dispositivo; agora derruba de verdade (logout, troca de senha, ban).
- Status do bot sempre aparecia "offline" por incompatibilidade API × tela.
- Cancelar o prompt de Force Premium aplicava premium **permanente**.
- Rotas async sem tratamento deixavam a requisição pendurada; `signOut()` no cliente compartilhado podia deslogar outro usuário.
- Soma de "membros totais" ficava errada com mais de 1000 servidores; `redeem-pack` podia gerar keys em duplicidade; keys para usuários eram enviadas mesmo já usadas.

**Segurança**: senhas/keys com `crypto` (antes `Math.random`), busca sem injeção de filtro, senha temporária não vai mais em notificação, tokens de reset/confirmação não saem do servidor (lista/backup), CSV sem injeção de fórmula, limite de login também por e-mail, parâmetros de rota validados, dev não consegue se auto-bloquear.

**Performance**: gzip (`npm install` instala `compression`), cache correto de estáticos (imagens 30d, CSS/JS por ETag), logo/fundo/ícones reduzidos (de ~1,7 MB para poucas dezenas de KB), cache de 15s na autenticação e 20-30s nas estatísticas, inserts em lote, scripts de terceiros não bloqueiam a tela no painel, polling de notificações pausa com a aba oculta, desligamento limpo no Render.

**Deploy**: rode `npm install` (novo pacote `compression`). Sessões antigas pedirão novo login uma única vez.

## Deploy na Vercel

1. **Root Directory:** `panel`. Em *Build and Deployment* deixe **Build Command** e **Install Command** SEM override (a Vercel roda `npm install` sozinha).
2. **Variáveis de ambiente** (Production + Preview): `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `PANEL_API_TOKEN`, `DISCORD_TOKEN`, `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `PANEL_URL` (ex.: `https://friopainel.vercel.app`, sem `/` no final) e `CRON_SECRET` (texto longo e aleatório).
3. No Supabase, em *Authentication → URL Configuration*, adicione o domínio da Vercel nas Redirect URLs.
4. Se faltar variável, o site mostra uma página "Configuração incompleta" listando o que falta.
5. Na Vercel a limpeza periódica roda pelo Cron (`vercel.json`, 1x/dia no plano Hobby) e o servidor é exportado com `module.exports = app` (sem `listen`).
6. Limites do modo serverless: rate limit e cache ficam em memória por instância; `/nuke` e `/take-members` podem estourar os 60s em servidores grandes.

## Login com Discord

- No **Discord Developer Portal → OAuth2 → Redirects** adicione exatamente: `https://SEU-DOMINIO/auth/discord/callback` (o mesmo domínio de `PANEL_URL`). Pode ser o mesmo app (`DISCORD_CLIENT_ID`/`DISCORD_CLIENT_SECRET`) usado pela verificação do bot.
- Quem já tem conta com o ID do Discord cadastrado entra direto, sem senha. Continuam valendo: e-mail confirmado e conta ativa e não banida.
- Quem não tem conta confirma o Discord e depois informa e-mail e senha. O cadastro exige Discord confirmado, e-mail e senha. A conta nasce ativa com o cargo `membro` (sem aprovação); vira `cliente` sozinha ao receber (ou resgatar) uma key; a staff também pode mudar manualmente. Membro não controla servidores nem keys.
- **Servidores automáticos:** o login pede também o escopo `guilds`. Em todo servidor onde o bot está (`bot_guilds.in_guild = true`) e a pessoa é dona ou tem a permissão Administrador, o painel grava a ligação em `user_guilds`; quem perde o cargo perde o acesso. O botão *Atualizar* em Meus Servidores refaz a checagem (quem logou antes desta versão precisa reconectar o Discord uma vez).
- O ID do Discord deixou de ser obrigatório no cadastro por e-mail. Se o banco reclamar de `NOT NULL`, rode: `ALTER TABLE panel_admins ALTER COLUMN discord_id DROP NOT NULL;`
- A autorização grava `access_token`/`refresh_token` em `verifications` (mesmo formato do bot), então o bot pode adicionar essa pessoa a servidores (`guilds.join`).
- Opcional: `OAUTH_STATE_SECRET` (se ausente usa `VERIFY_SECRET` ou a service key) assina o `state` do OAuth.

## Login: Discord + e-mail e senha (obrigatório)

- Todo login passa pelo Discord (OAuth) **e** depois pede e-mail e senha da conta. Sem o Discord confirmado, o servidor nem tenta a senha.
- Conta antiga (sem Discord vinculado): entra com o Discord, informa o e-mail e a senha de sempre, e o Discord fica vinculado.
- O Discord da conta tem que ser o mesmo do login (senão: "Este Discord não pertence a esta conta").
- Todo login renova a permissão `guilds`, então contas sem essa permissão são obrigadas a autorizar de novo.
- Cargos: cadastro novo = `membro`; vira `cliente` sozinho ao receber (ou resgatar) uma key. Membro não controla servidores.

## Verificação de membros pelo site

Substitui o site externo que o bot usava. O botão **Verificar** do bot abre:

```
https://SEU-PAINEL/verificacao-discord/<id-unico>/callback
```

1. A página mostra **Verificando…** e confere o link (assinado pelo bot com o `DISCORD_CLIENT_SECRET`, válido por 15 min).
2. Manda a pessoa autorizar no Discord (precisa ser a mesma conta que clicou no botão).
3. O bot confirma que ela está no servidor (job `oauth`), e aparece o **captcha** (5 tentativas).
4. IP, navegador, sistema, tela, fuso e idioma ficam em `verification_logs` (aba **Verificações** do painel, para dev/admin).
5. O painel cria o job `verified`; o bot dá o cargo de verificado, avisa no canal de logs (opcional) e a página leva a pessoa de volta ao Discord.

Configuração:
- Rode `supabase-verificacao.sql` no Supabase (tabelas `site_verifications`, `verification_jobs`, `verification_logs`).
- No painel, `DISCORD_CLIENT_SECRET` precisa ser **o mesmo** do bot. Não precisa cadastrar redirect novo (usa `/auth/discord/callback`).
- No bot, defina `PANEL_URL=https://SEU-PAINEL` (sem `/` no fim). O bot consulta `PANEL_URL/api/bot-jobs` a cada poucos segundos.

## Banco de dados (pasta `sql/`)
Rode `sql/00-TUDO.sql` no SQL Editor do Supabase (ou os arquivos 01→04 em ordem). Veja `sql/README.md`.

## Categoria "Verificados" (dev/admin)
Menu **Verificados**: *Visão geral* (totais, gráfico de 14 dias, servidores, atividade), *Membros verificados* (busca, renovar/remover autorização, "Levar todos" para um servidor sem limite, em lotes) e *Logs de verificação* (filtros, paginação, CSV). Ao entrar com o Discord a pessoa autoriza o escopo `guilds.join`; os tokens ficam só no servidor (nunca vão ao navegador).

## Frio Academy (`/academy`)

Plataforma de cursos dentro do mesmo projeto. O painel continua abrindo em `/`.

| Endereço | O que é |
| --- | --- |
| `/academy` | Página pública |
| `/academy/entrar` | Login em duas etapas (Discord, depois e-mail e senha) |
| `/academy/app` | Área do aluno e administração |
| `/academy/conquista/<código>` | Validação pública da Conquista Digital |

### Como ligar

1. No Supabase, abra **SQL Editor**, cole todo o `sql/academy.sql` e rode. Pode rodar de novo sem perder dados. Ele cria as tabelas `academy_*` e os buckets `academy` (privado) e `academy-public` (capas).
2. Publique o projeto. Não há variável de ambiente nova e o redirect do Discord é o mesmo do painel.
3. Entre em `/academy/entrar` com a conta DEV do painel. As telas de administração aparecem no menu.

### Permissões

- **DEV** (o mesmo do painel): controle total.
- **ADMIN da Academy**: só o que o DEV liberar em Gerenciar alunos → abrir a pessoa → Permissões de ADMIN.
- Suspensão e bloqueio valem só na Academy; o painel não é afetado.

### Limites

- O tamanho máximo de cada vídeo é o do seu plano no Supabase Storage (no plano grátis, 50 MB). Também dá para usar um link `https` direto de um `.mp4` ou `.webm`.
- As Keys aparecem completas só no momento da criação; o banco guarda apenas o código embaralhado (hash).
- Código: servidor em `academy/`, telas em `public/academy-*.html` e `public/assets/academy/`.
