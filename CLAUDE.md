# Birdify — instruções para Claude Code

Sistema de gestão de golfe multi-clubes (SaaS). Node/Express + MySQL (`golf_db`) no backend, React no frontend, deploy manual numa VPS Hostinger.
Repo: `essercodestudio/birdify-web` (branch `main`). Produção: `birdify.com.br` + domínios/subdomínios por clube.

## Memória entre sessões

Este projeto usa a memória persistente do Claude Code (pasta `memory/` dentro de
`~/.claude/projects/<slug-do-caminho-do-projeto>/`, fora do repositório). Ela guarda
decisões de produto, gotchas operacionais, TODOs abertos e preferências de trabalho
acumuladas ao longo de várias sessões — **releia o `MEMORY.md` dessa pasta e os
arquivos `project_*.md` / `feedback_*.md` relevantes no início de qualquer sessão
nova antes de propor mudanças**, em vez de redescobrir contexto do zero.

**Aviso importante:** essa pasta é indexada pelo caminho absoluto do projeto no
disco (um "slug"), não por um ID de projeto estável. Se você abrir este repo a
partir de um caminho diferente do de sessões anteriores (outra máquina, outro
usuário do SO, ou um path com convenção diferente, ex. `C:/Users/...` vs
`/Users/...`), a pasta `memory/` desta sessão pode aparecer vazia mesmo que
exista conteúdo relevante gravado sob outro slug. Nesse caso:

1. Rode `find ~/.claude/projects -maxdepth 1 -type d` e procure variantes do
   nome deste projeto (`golf-scorer`) com slugs diferentes.
2. Se achar uma pasta `memory/` com mais conteúdo, copie os `.md` para a pasta
   do slug ativo antes de assumir que não há histórico.

Detalhes desse incidente (já ocorreu uma vez, 2026-09-15) estão em
`reference_memoria_por_maquina.md` dentro da própria pasta de memória.

## Regras que a memória já documenta (resumo rápido)

- Comunicação sempre em português (pt-BR).
- JWT é o único mecanismo de auth — não introduzir outro.
- Multi-tenant: toda query nova filtra por `req.club.id`.
- Toda mudança de schema atualiza `backend/docs/SCHEMA.sql` no mesmo commit da migration.
- Produção é operada pelo usuário — Claude nunca roda comando destrutivo direto em prod; ele digita.
- Features grandes entram em "ondas" pequenas, validadas em produção entre elas.

Para o racional completo de cada regra e o estado atual do projeto, ver a
pasta de memória — não duplicar esse conteúdo aqui.

## Regras de produto (roadmap "jogador no centro", out/2026)

- Handicap é sempre **"handicap informado"** (declarado pelo jogador). Não calcular índice oficial/WHS, não integrar federação.
- Sem GPS, sem linguagem de apostas.
- Cobrança do jogador: **não implementada**. Lançamento é 100% grátis; só existe a base (campo de plano, função central de entitlement, eventos de uso). Reservar tee time é sempre grátis.
- IA: só com opt-in explícito (LGPD), mínimo de dados, atrás de feature flag desligada. Cálculo (estatísticas/regras) fica separado; a IA só redige texto a partir de dados já calculados.
- Nada pago, nenhuma chave de API nova, nenhum deploy e nenhuma migration em produção sem aprovação explícita do usuário.
- "Treino do dia" = partida com amigos (sala com código). "Plano de prática" = drills individuais. Não confundir os nomes.

## Stack

| Camada | Tecnologia |
|---|---|
| Backend | Node.js + Express 5, `mysql2` (pool, queries parametrizadas, sem ORM), `jsonwebtoken`, `bcryptjs`, `helmet`, `express-rate-limit`, `multer`, `socket.io`, `node-cron`, `nodemailer`, `exceljs` |
| Banco | MySQL 8.0.46, banco `golf_db`, `sql_mode` com `STRICT_TRANS_TABLES` |
| Frontend | React 19 (Create React App / `react-scripts` 5), `react-router-dom` 7, `axios`, `socket.io-client`, `react-icons` (Lucide `lu`), `react-hot-toast`, `html-to-image`, PWA via Workbox (service worker) |
| Tempo real | Socket.io (rooms `training:{groupId}` e `training:ranking`) |
| Testes | Backend: jest + supertest (`backend/tests/`) contra `golf_db_test` local. Regressão E2E via `scripts/verify/*.js` (Playwright + seed direto no MySQL) |
| Infra | VPS Hostinger Ubuntu 22.04, Nginx (proxy `/api`, `/socket.io`, estáticos `/uploads`), PM2 (`birdify-api`), Let's Encrypt |

## Estrutura de pastas

```
backend/
  server.js            # app Express, CORS, rate-limit, uploads avatar/sponsor, Socket.io, "Detetive de Domínios" (tenant)
  db.js                # pool mysql2
  middlewares/authMiddleware.js   # requireAuth, requireAdmin (JWT + club_admins), blockAdmin
  routes/*.js          # 1 arquivo por módulo, montados em /api/<modulo>
  controllers/*.js     # lógica + SQL (sem camada de repositório)
  services/            # cronService, socketService, CircuitService, resultKindHelpers, MercadoPagoService (WIP)
  utils/               # duplaName, paymentVault (WIP)
  migrations/          # YYYY_MM_DD_nome.sql, aplicadas à mão (local e VPS)
  docs/SCHEMA.sql      # schema documentado — INFERIDO, diverge do banco real em vários pontos
  public/uploads/      # avatars, sponsors, holes/{clubId}, tournaments/{clubId}
frontend/src/
  App.js               # rotas (PlayerRoute / AdminRoute / públicas)
  pages/               # telas (Player*, Admin*, Training*, Tournament*, TeeTimes...)
  components/          # PlayerShell, PlayerBottomNav, ProfileModal, AdminUI (kit admin), ScorephotoCard...
  context/ClubContext.js  # tema do clube via /api/theme
  services/            # api (axios), authStorage, socket, syncService (fila offline), media
  utils/ hooks/
scripts/verify/        # scripts de regressão Playwright (package.json próprio)
docs/                  # runbooks (novo clube, deploy duplas)
landing/               # landing estática app.birdify.com.br (deploy via scp)
```

## Multi-tenant (como funciona hoje)

- `server.js` resolve o clube por `req.hostname` → `SELECT * FROM clubs WHERE domain = ?` → `req.club`. Domínio desconhecido ou erro → clube `id=1` ("Birdify Padrão").
- Fora de produção, o header `Origin` sobrescreve o hostname (usado pelos verify multi-tenant). Em produção **nunca**.
- `users` é global (sem `club_id`). Vínculo admin↔clube em `club_admins`. **Não existe vínculo jogador↔clube.**
- Toda query de dado de clube deve filtrar por `req.club.id` (direto ou via JOIN com `tournaments`/`courses`/`training_groups`).

## Rodar local (Mac)

Atalho: `./scripts/local/dev.sh` sobe tudo (logins de teste e fluxo completo em `docs/FLUXO_DE_TRABALHO.md`).

1. MySQL local (8.0.46, porta 3307): `~/mysql-local/start.sh` (parar: `~/mysql-local/stop.sh`).
   Cliente: `~/mysql-local/server/bin/mysql -h127.0.0.1 -P3307 -uroot golf_db`.
2. Backend: `cd backend && npm install && npm run dev` (nodemon) ou `node server.js` → `:3001`.
3. Frontend: `cd frontend && npm install && npm start` → `:3000`.
4. Acessar por `http://localhost:3000` (não `127.0.0.1` — CORS compara string exata). `localhost` cai no clube 1.
5. Gotcha: `backend/.env` veio do Windows com CRLF — use `tr -d '\r'` se fizer `source`.
6. Build de produção do front: `cd frontend && npm run build` (o lint `react-app` roda no build).
7. Regressão E2E: `cd scripts/verify && npm install && node <script>.js` (backend e front no ar; scripts com browser usam o canal `msedge`).

## Testes e lint

- `cd backend && npm test` — jest + supertest, sem abrir porta. O `globalSetup` **recria** `<DB_NAME>_test` clonando só a estrutura do banco local (o banco de origem é só lido). Travas: nome precisa terminar em `_test` e `DB_HOST` precisa ser local.
- Fixtures em `backend/tests/helpers/fixtures.js`: clubes A (`clube-a.test`) e B (`clube-b.test`), admins, jogadores, campos, torneios, treinos, circuitos. O clube é escolhido pelo header `Host` (`api(HOSTS.clubA, userId)`), mesmo caminho de produção.
- Bug conhecido ainda não corrigido = `test.failing` com o comportamento correto. Ao corrigir, trocar por `test`.
- Toda query/endpoint novo com dado de clube ganha teste de isolamento em `backend/tests/isolation/`.
- Lint: `cd backend && npm run lint` e `cd frontend && npm run lint` (0 erros exigido; warnings legados tolerados). Build: `cd frontend && npm run build`.

## Deploy (manual, Hostinger) — quem executa em produção é o usuário

1. Local: commit + `git push` (só com aprovação).
2. VPS: `cd /var/www/golf-scorer && git pull`.
3. Migration (se houver): backup (`mysqldump`) → `mysql -u root -p golf_db < backend/migrations/<arquivo>.sql`. **Banco antes do código.**
4. Backend mudou: `pm2 restart birdify-api` (+ `npm install` se `package.json` mudou).
5. Frontend mudou: `cd frontend && npm run build` (Nginx serve `frontend/build/`).
6. Conferir `pm2 logs birdify-api --lines 30` e hard refresh no navegador.
Detalhes e runbook de clube novo: `docs/RUNBOOK_NOVO_CLUBE.md` e memória `project_deploy_flow.md`.

## Convenções

- Migrations: `backend/migrations/YYYY_MM_DD_nome.sql`, aditivas, idempotentes quando possível, com bloco de rollback comentado; atualizar `backend/docs/SCHEMA.sql` no mesmo commit.
- SQL sempre parametrizado (`?`); nunca interpolar input do cliente.
- Identidade do usuário vem do JWT (`req.user.id`), nunca de `user_id` do body/query.
- Rotas: `requireAuth` (logado), `requireAdmin` (ADMIN + admin do clube atual), `blockAdmin` (ações de jogador).
- Frontend: estilos inline, tema dark (`#0f172a` / `#1e293b` / `#334155`), accent `club.primary_color`, zero emoji na UI (ícones Lucide), telas admin com o kit `components/AdminUI.js`.
- Socket: room por grupo; mudança de buraco no scorecard é sempre manual.
- Paleta de score: eagle/HiO amarelo, birdie verde, par cinza neutro, bogey+ vermelho.
- Commits pequenos, em português, prefixo `feat|fix|docs|test(escopo):`. Branch por fase; nada de push na `main` sem aprovação.

## Variáveis de ambiente (sem valores)

**Backend (`backend/.env`)**: `PORT`, `NODE_ENV`, `JWT_SECRET`, `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`,
`EMAIL_HOST`, `EMAIL_USER`, `EMAIL_PASS`, `FRONTEND_URLS` (CORS, separado por vírgula), `FRONTEND_URL` (links de e-mail),
`MP_CLIENT_ID`, `MP_CLIENT_SECRET`, `PAYMENT_ENCRYPTION_KEY` (Mercado Pago — WIP, não ligado em produção).

**Frontend (`frontend/.env*`)**: `REACT_APP_API_URL`, `REACT_APP_SOCKET_URL`, `REACT_APP_MEDIA_URL`, `REACT_APP_MARKETING_URL`,
`GENERATE_SOURCEMAP=false` e `INLINE_RUNTIME_CHUNK=false` em produção.
