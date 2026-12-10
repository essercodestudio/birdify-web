# Roteiro: deploy da onda de segurança (S1, dez/2026)

Quem executa na VPS é você. **Um comando por vez**: cole, espere terminar, confira, cole o próximo.
Senhas nunca vão na linha de comando. Elas são digitadas quando o programa pede, ou editadas no `nano`.

O que esta onda muda:

- **Upload de imagem:** só aceita imagem de verdade. Fecha o furo de XSS por `.html`/`.svg`.
- **Login:**
  - deixa de revelar quais e-mails têm conta;
  - o limite de tentativas passa a valer por pessoa, e não para todos juntos;
  - limite também em "esqueci a senha" e "redefinir senha".
- **Senha:**
  - mínimo de 8 caracteres;
  - o código do "esqueci a senha" é guardado só como hash;
  - trocar a senha desconecta todos os aparelhos.
- **Sessão:**
  - botão "Sair de todos os aparelhos" (aba Mais);
  - "manter conectado" passa de 365 para 90 dias;
  - admin rebaixado perde o acesso na hora.
- **Bibliotecas atualizadas:** zera a falha crítica.
- **Backup diário automático** do banco e das imagens, com cópia para o Mac.
- **Usuário próprio do MySQL para o app**, que deixa de usar o root, e troca da senha root que vazou em agosto.

Ninguém é deslogado no deploy: os logins atuais continuam valendo.

---

## Fase 1: código e migration (5 a 10 min)

**1.1 Conferir a versão do Node.** Precisa ser 20 ou maior. Se aparecer `v18` ou menor, **pare e me avise**.

```bash
node -v
```

**1.2 Entrar na pasta e atualizar o código**

```bash
cd /var/www/golf-scorer
```

```bash
git status --short
```

Se aparecer algum arquivo `M` (modificado), me mande a saída antes de continuar.

```bash
git pull
```

**1.3 Backup da tabela users e migration.** Banco antes do código.

```bash
mysqldump -u root -p --single-transaction golf_db users > /root/backups/pre_users_token_version_$(date +%F).sql
```

```bash
mysql -u root -p golf_db < backend/migrations/2026_12_09_users_token_version.sql
```

```bash
mysql -u root -p golf_db -e "SHOW COLUMNS FROM users LIKE 'token_version'"
```

Esperado: uma linha `token_version | int | NO | | 0`.

**1.4 Backend**

```bash
cd /var/www/golf-scorer/backend
```

```bash
npm install --omit=dev
```

```bash
pm2 restart birdify-api
```

```bash
pm2 logs birdify-api --lines 30 --nostream
```

Esperado: nada de `ERR_ERL_UNEXPECTED_X_FORWARDED_FOR` e nada de `JWT_SECRET não definido`.
Se aparecer `Aviso de segurança: JWT_SECRET tem menos de 32 caracteres`, veja a Fase 4.

**1.5 Frontend**

```bash
cd /var/www/golf-scorer/frontend
```

```bash
npm install
```

```bash
npm run build
```

**1.6 Teste rápido no celular**

1. Login com senha errada: aparece "E-mail ou senha incorretos." e a tela não recarrega.
2. Login certo: entra normal.
3. Aba **Mais**: aparece "Sair de todos os aparelhos" abaixo de "Sair da conta". Não precisa clicar.

**Rollback:** `git checkout <commit anterior>`, `pm2 restart birdify-api` e o build do front.
A coluna nova não atrapalha o código antigo, então não precisa desfazer a migration.

---

## Fase 2: usuário próprio do MySQL e troca da senha root (10 min)

Hoje o app conecta no banco como **root**. Se alguém explorar uma falha no app, tem o banco inteiro.
Com usuário próprio, o app só lê e grava dados do `golf_db`.

**2.1 Gerar duas senhas fortes.** Elas aparecem na tela e não ficam no histórico. Copie cada uma para o seu gerenciador de senhas.

```bash
openssl rand -base64 24
```

```bash
openssl rand -base64 24
```

A primeira será a do **app** e a segunda a do **backup**.

**2.2 Criar os usuários.** Entre no MySQL; ele vai pedir a senha root atual.

```bash
mysql -u root -p
```

Já dentro do `mysql>`, rode **um por vez**, trocando `SENHA_APP` e `SENHA_BACKUP` pelas senhas geradas.
O cliente do MySQL não grava no histórico linhas com `IDENTIFIED`.

```sql
CREATE USER 'birdify_app'@'localhost' IDENTIFIED BY 'SENHA_APP';
```

```sql
CREATE USER 'birdify_app'@'127.0.0.1' IDENTIFIED BY 'SENHA_APP';
```

```sql
GRANT SELECT, INSERT, UPDATE, DELETE ON golf_db.* TO 'birdify_app'@'localhost', 'birdify_app'@'127.0.0.1';
```

```sql
CREATE USER 'birdify_backup'@'localhost' IDENTIFIED BY 'SENHA_BACKUP';
```

```sql
GRANT SELECT, SHOW VIEW, TRIGGER, LOCK TABLES ON golf_db.* TO 'birdify_backup'@'localhost';
```

```sql
exit
```

**2.3 Trocar o usuário do app no .env**

```bash
cd /var/www/golf-scorer/backend
```

```bash
cp .env /root/backups/env_pre_s1_$(date +%F)
```

```bash
nano .env
```

Troque `DB_USER=root` por `DB_USER=birdify_app` e o `DB_PASSWORD=` pela **SENHA_APP**.
Para salvar: Ctrl+O, Enter, Ctrl+X.

```bash
pm2 restart birdify-api
```

```bash
pm2 logs birdify-api --lines 20 --nostream
```

Esperado: `Pool de conexões MySQL configurado` e **nenhum** `Access denied`.
Abra o app no celular e confira que o ranking ou um torneio carrega.

> Se aparecer `Access denied`: volte o .env com `cp /root/backups/env_pre_s1_<data> .env` e rode `pm2 restart birdify-api`. Depois me mande o erro.

**2.4 Trocar a senha root.** Faça isso só depois do 2.3 funcionando: o app já não usa o root.
Gere a nova senha:

```bash
openssl rand -base64 24
```

```bash
mysql -u root -p
```

```sql
ALTER USER 'root'@'localhost' IDENTIFIED BY 'NOVA_SENHA_ROOT';
```

```sql
exit
```

Guarde a nova senha root no gerenciador de senhas. Ela passa a ser usada só para migrations e manutenção.
A senha antiga, que vazou no histórico, não vale mais.

**2.5 Limpar o histórico do terminal**, onde ficou a senha antiga:

```bash
history -c && history -w
```

---

## Fase 3: backup automático diário (5 min)

**3.1 Credencial do backup** num arquivo que só o root lê:

```bash
nano /root/.birdify-backup.cnf
```

Conteúdo (troque a senha):

```
[client]
user=birdify_backup
password=SENHA_BACKUP
```

```bash
chmod 600 /root/.birdify-backup.cnf
```

**3.2 Rodar uma vez na mão**

```bash
/var/www/golf-scorer/infra/backup/birdify-backup.sh
```

Esperado: `banco ok`, `imagens ok` e `fim`. Se der erro, me mande a saída.

**3.3 Agendar para todo dia.** Roda às 03:30 no horário do servidor.

```bash
echo '30 3 * * * root /var/www/golf-scorer/infra/backup/birdify-backup.sh >> /var/log/birdify-backup.log 2>&1' > /etc/cron.d/birdify-backup
```

```bash
chmod 644 /etc/cron.d/birdify-backup
```

No dia seguinte, confira com `tail /var/log/birdify-backup.log`.

**3.4 Cópia para o Mac.** No **Mac**, não na VPS. Se a VPS sumir, o backup não pode sumir junto:

```bash
cd ~/Desktop/golf-scorer && BIRDIFY_VPS=root@<IP-da-VPS> ./scripts/local/puxar-backup.sh
```

Os arquivos ficam em `~/Backups/birdify`. Rode uma vez por semana, ou me peça para agendar no Mac.

---

## Fase 4: conferências (me mande as saídas)

Estes comandos só **mostram** informação, não mudam nada.

```bash
awk -F= '/^JWT_SECRET=/{print "tamanho do JWT_SECRET:", length($2)}' /var/www/golf-scorer/backend/.env
```

Esse comando mostra só o tamanho do segredo, não o valor. Se for menor que 32, eu passo o roteiro para trocar.
A troca desconecta todo mundo uma vez.

```bash
ss -tlnp | grep -E ':3001|:3306'
```

```bash
ufw status
```

Esses dois mostram se a API (3001) e o MySQL (3306) estão expostos para a internet.

```bash
find /var/www/golf-scorer/backend/public/uploads -type f ! -iname '*.jpg' ! -iname '*.jpeg' ! -iname '*.png' ! -iname '*.webp' ! -iname '*.gif' | head -20
```

Esse lista arquivos que não são imagem e que já tinham sido enviados. O esperado é vir vazio.

```bash
nginx -T 2>/dev/null | grep -nE "server_name|location|add_header"
```

Com esse eu monto os cabeçalhos de segurança do Nginx: HSTS, `nosniff` e uma proteção extra na pasta `/uploads`.

---

## Fora do servidor (você, no navegador)

- **Hostinger:**
  - renovação automática da VPS ligada;
  - verificação em 2 etapas na conta.
- **GitHub:** verificação em 2 etapas na conta `essercodestudio`.
- **Gmail do e-mail de suporte:** verificação em 2 etapas (a senha de app continua funcionando).

---

## Risco aceito (documentado)

- **`exceljs` → `unzipper`:** há uma falha conhecida ao **abrir** arquivos zip/xlsx. O Birdify só **gera** planilhas e nunca abre arquivo enviado por alguém, então não é explorável. Não existe versão corrigida.
- **`react-scripts`, ferramenta de build do front:** os avisos são do ambiente de build e não vão para o celular do usuário. A correção é migrar para Vite em uma onda futura.
