# App sempre na versão nova depois do deploy (dez/2026)

Problema encontrado no teste de QA (15/12/2026): depois de um deploy, o celular podia
continuar na versão velha ou abrir o app **em branco**. Três causas, três correções:

| Causa | Correção | Onde |
|---|---|---|
| Service worker antigo guardava tudo e trocava o JS velho pelo `index.html` novo | SW novo (Workbox) + aviso "Nova versão disponível" | código (já no commit) |
| Nginx sem `Cache-Control`: o navegador guardava o `index.html` por horas | Cabeçalhos de cache por tipo de arquivo | Nginx da VPS (você aplica, uma vez) |
| `npm run build` apaga a pasta `build/` e o JS da versão anterior some na hora | Build em pasta nova e troca no fim | Roteiro de deploy (a partir de agora) |

O primeiro deploy com o SW novo troca sozinho, uma vez, quem estava no SW antigo
(1 recarregamento). Dali em diante, versão nova aparece como aviso com botão **Atualizar**.

---

## 1. Nginx: cabeçalhos de cache (uma vez)

Vale para **todo bloco que serve o app** (`frontend/build`): o bloco dos clubes em
`/etc/nginx/sites-available/birdify` e o bloco `app.birdify.com.br` em `landing-app`.
Antes de editar, me mande a saída de:

```bash
nginx -T 2>/dev/null | grep -nE "server_name|root|location|try_files|expires|add_header"
```

O objetivo, dentro de cada bloco que tem `root /var/www/golf-scorer/frontend/build;`:

```nginx
location = /index.html        { add_header Cache-Control "no-cache" always; }
location = /service-worker.js { add_header Cache-Control "no-cache, no-store, must-revalidate" always; }
location = /manifest.json     { add_header Cache-Control "no-cache" always; }
location /static/ {
    try_files $uri =404;
    add_header Cache-Control "public, max-age=31536000, immutable" always;
}
location / {
    try_files $uri $uri/ /index.html;
    add_header Cache-Control "no-cache" always;
}
```

- `no-cache` no `index.html`: o navegador sempre confere com o servidor se mudou (é rápido, 304).
- `/static/` com `=404`: arquivo de versão velha que não existe mais dá erro claro, e não
  vira o `index.html` disfarçado de JS (causa da tela branca).
- Não pode haver dois `location /` no mesmo bloco: substitua o existente.

Depois: `nginx -t` (tem que dizer `ok`) e `systemctl reload nginx`.

## 2. Build do frontend sem apagar a versão no ar (todo deploy)

No lugar de `npm run build`, dentro de `/var/www/golf-scorer/frontend`:

```bash
BUILD_PATH=build_new npm run build
```

```bash
cp -rn build/static/. build_new/static/
```

```bash
rm -rf build_old && mv build build_old && mv build_new build
```

- O site continua servindo a versão atual durante o build inteiro.
- O `cp -rn` mantém os arquivos da versão anterior: quem ainda está com ela aberta não quebra.
- `build_old` fica como volta rápida: `mv build build_quebrado && mv build_old build`.
