# Fluxo de trabalho — testar local e subir pra produção

## 1. Subir o ambiente LOCAL

```bash
./scripts/local/dev.sh
```

Abra **http://localhost:3000** (não use `127.0.0.1`). Ctrl+C derruba tudo.

## 2. Logins de teste (só no LOCAL)

Senha de todos: `teste123`

| E-mail | Papel |
|---|---|
| admin@teste.local | Admin (todos os clubes) |
| jogador1@teste.local | Jogador |
| jogador2@teste.local | Jogadora |
| jogador3@teste.local | Jogador |

Se sumirem: `cd backend && node scripts/seed-usuarios-teste.js`

## 2b. Banco do ZERO com dados falsos (sem precisar de produção)

Existem dois bancos no MySQL local:

| Banco | O que tem | Como subir o app |
|---|---|---|
| `golf_db` | Cópia de produção (dados reais) | `./scripts/local/dev.sh` |
| `golf_db_dev` | Criado do zero, só dados falsos | `./scripts/local/dev.sh --zero` |

Criar ou recriar o `golf_db_dev` (apaga e monta de novo em segundos):

```bash
./scripts/local/novo-banco.sh
```

O comando monta a estrutura a partir de `backend/db/base.sql`, aplica as migrations mais novas que ela e preenche com
dados falsos (`backend/scripts/seed-dev.js`). Os dados são 2 clubes, um campo de 18 buracos com 4 tees, um torneio
aberto, um torneio concluído com scores, um treino e um circuito. Os logins são
`admin@teste.local` e `jogador1..8@teste.local`, todos com a senha `teste123`.

**Migration nova:** crie em `backend/migrations/`. O `novo-banco.sh` aplica sozinho toda migration com nome mais novo
que a linha `ULTIMA_MIGRATION` do `base.sql`. Para testar, rode `./scripts/local/novo-banco.sh` de novo. Para
"atualizar a foto" da estrutura, aplique a migration no `golf_db` e rode `./scripts/local/gerar-base-sql.sh`.

## 3. Atualizar o banco local com dados de produção (1x por mês, ou quando precisar)

Na **VPS** (você digita):

```bash
mysqldump -u root -p --single-transaction --routines golf_db > /root/backups/golf_db_$(date +%F).sql
```

No **Mac**:

```bash
scp root@<IP-DA-VPS>:/root/backups/golf_db_AAAA-MM-DD.sql ~/Downloads/
./scripts/local/reset-db-local.sh ~/Downloads/golf_db_AAAA-MM-DD.sql
```

O script faz backup do banco local antes, pede confirmação e recria os logins de teste.

## 4. Ciclo de cada funcionalidade nova

1. `git checkout main && git pull && git checkout -b feat/nome-curto`
2. Programar e testar no navegador (`./scripts/local/dev.sh`): como jogador e como admin.
3. Antes de subir, tudo verde:
   ```bash
   cd backend && npm test && npm run lint
   cd ../frontend && npm run lint && npm run build
   ```
4. Juntar na main: `git checkout main && git merge feat/nome-curto && git push`

## 5. Checklist de deploy (PRODUÇÃO — você digita na VPS)

```bash
cd /var/www/golf-scorer && git pull
```

Depois, só o que se aplica:

- [ ] **Tem migration?** Primeiro backup, depois a migration (banco antes do código):
  `mysqldump -u root -p golf_db > /root/backups/pre_<nome>_$(date +%F).sql`
  `mysql -u root -p golf_db < backend/migrations/<arquivo>.sql`
- [ ] **Mudou `package.json`?** `npm install` na pasta que mudou
- [ ] **Mudou backend?** `pm2 restart birdify-api`
- [ ] **Mudou frontend?** `cd frontend && npm run build`
- [ ] Conferir: `pm2 logs birdify-api --lines 30` (4 linhas de startup, sem erro)
- [ ] Abrir o site, Ctrl+Shift+R, testar a funcionalidade nova

Se der errado: `git checkout <commit-anterior>` + build/restart; banco volta pelo backup.
