# Deploy

Site estático no GitHub Pages (branch `main`, pasta raiz). Não há etapa de build: o que está no repositório é o que vai ao ar.

## Arquivos

- `index.html`, `css/site.css`, `js/head.js`, `js/site.js`, `js/gallery.js`, `js/booking.js`: site público
- `admin.html`, `css/admin.css`, `js/admin.js`: painel e recuperação de senha
- `admin.webmanifest`, `assets/admin-icon.png`: nome e ícone do painel na tela inicial do celular
- `js/config.js`: endereço do Supabase e funções usadas pelas duas páginas
- `supabase/security.sql`: regras de acesso do banco, para rodar no SQL Editor
- `supabase/bookings.sql`: formulário de pedidos (tabela, limites e validação). Rodar no SQL Editor depois do `security.sql`. Enquanto não rodar, o formulário não aparece no site e o WhatsApp continua funcionando

## Ver no computador

```bash
python3 -m http.server 4173
```

Abra http://localhost:4173. As datas e a galeria vêm do Supabase real.

## Cuidados

- Nunca coloque a chave `service_role` nem o e-mail do admin no repositório, que é público.
- As duas páginas têm uma Content-Security-Policy no `<head>`. Um serviço novo (fonte, script, imagem) só funciona depois de liberado ali.
- Para trocar a versão do `supabase-js`, troque também o `integrity` no `admin.html`.
- Uma foto nova em `assets/gallery/` pede versões WebP de mesmo nome em `w800/` e `w1600/`. Sem elas o site usa a original. Fotos enviadas pelo painel não precisam disso.
