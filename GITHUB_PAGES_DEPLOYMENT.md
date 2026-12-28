# Publicar no GitHub Pages

O site é publicado a partir da branch `main`, pasta raiz. Cada push na `main` atualiza https://moreirart.com em cerca de um minuto. Não há etapa de build.

```bash
git add index.html admin.html admin.webmanifest css js assets
git commit -m "Descreva a mudança"
git push origin main
```

Depois de publicar, confira no celular e no computador: galeria, datas, botão do WhatsApp e login em https://moreirart.com/admin.html.

Se a mudança não aparecer, espere 10 minutos (cache do GitHub) e recarregue.

Mais detalhes em [DEPLOYMENT.md](DEPLOYMENT.md).
