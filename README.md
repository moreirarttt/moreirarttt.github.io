# moreirart.com

Site estático no GitHub Pages (branch `main`, pasta raiz). Não há etapa de build nem dependências: o que está no repositório é o que vai ao ar.

## Arquivos

- `index.html`, `css/site.css`, `js/head.js`, `js/site.js`, `js/gallery.js`, `js/booking.js`: site público
- `book.html`, `js/book.js`: página só com o formulário, para usar em anúncios (https://moreirart.com/book). Não tem link no site e pede para o Google não listar. O formulário é uma cópia do `index.html`: mude nos dois, os testes avisam. Os pedidos chegam no painel com "From ad"
- `privacy.html`, `js/consent.js`: aviso de privacidade e pergunta sobre cookies. O Analytics e o Pixel da Meta só carregam depois do aceite, e o "Lead" é contado na página de confirmação. Um serviço novo que receba dados do visitante precisa entrar no aviso
- `thanks.html`, `js/thanks.js`: confirmação depois de enviar, para os dois formulários. O pedido fica só na aba (`sessionStorage`), nunca no endereço
- `404.html`: aparece quando o endereço não existe
- `admin.html`, `css/admin.css`: painel. `js/admin.js` tem a base (telas, menu, avisos), e cada parte tem seu arquivo: `admin-requests.js`, `admin-dates.js` (datas e mensagem), `admin-gallery.js`, `admin-styles.js` (estilos da abertura do site) e `admin-login.js` (entrada e recuperação de senha, sempre o último)
- `admin.webmanifest`, `assets/admin-icon.png`: nome e ícone do painel na tela inicial do celular
- `js/config.js`: endereço do Supabase e funções usadas pelas duas páginas
- `supabase/tables.sql`: as três tabelas originais, só para recriar o banco do zero
- `supabase/security.sql`: regras de acesso do banco, para rodar no SQL Editor
- `supabase/bookings.sql`: formulário de pedidos (tabela, limites e validação). Rodar depois do `security.sql`. Sem ele, o formulário não aparece no site e o WhatsApp continua funcionando
- `supabase/notify.sql`: e-mails de cada pedido, pelo Resend: aviso para o Thiago e confirmação para o cliente que escolheu Email. Precisa do domínio verificado no Resend. Rodar depois do `bookings.sql`. A chave do Resend fica só no Vault do Supabase, com o nome `resend_key`, nunca no repositório
- `supabase/awake.sql`: tarefa diária (05:17 UTC) que só grava a hora em uma tabela própria, para diminuir a chance de o Supabase grátis pausar em uma semana parada. Não é garantia. Rodar depois do `security.sql`
- `tests/`: testes das funções e dos arquivos que as páginas pedem

## Ver no computador

```bash
python3 -m http.server 4173
```

Abra http://localhost:4173. As datas, a galeria e os pedidos usam o Supabase real.

## Publicar

```bash
npm run bump   # só se mudou algo em js/ ou css/
npm test
git add -A
git commit -m "Descreva a mudança"
git push origin main
```

Cada push na `main` atualiza https://moreirart.com em cerca de um minuto. Depois, confira no celular e no computador: galeria, datas, formulário, botão do WhatsApp e login em https://moreirart.com/admin.html.

## Cuidados

- O GitHub guarda cada arquivo em cache por 10 minutos. O `?v=` nos links e o `checkVersion` nos scripts evitam misturar arquivos antigos e novos. Ao mudar JS ou CSS, rode `npm run bump`; os testes avisam se faltar.
- Nunca coloque a chave `service_role` nem o e-mail do admin no repositório, que é público.
- As duas páginas têm uma Content-Security-Policy no `<head>`. Um serviço novo (fonte, script, imagem) só funciona depois de liberado ali.
- Para trocar a versão do `supabase-js`, troque também o `integrity` no `admin.html`.
- Uma foto nova em `assets/gallery/` pede versões WebP de mesmo nome em `w160/`, `w800/` e `w1600/`. Os testes avisam se faltar. Fotos enviadas pelo painel não precisam disso.
