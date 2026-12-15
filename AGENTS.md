# LIGA Catalog

- Desenvolva um showroom digital independente para a LIGA SPORTS UNIFORMES. Use o site oficial como referência de identidade visual e mantenha a operação do site da Nuvemshop intacta.
- Apresente os modelos de uniformes personalizados e direcione os visitantes para solicitações de orçamento. O catálogo não terá preços, checkout ou pagamentos.
- Use preto (#000000), fundo secundário (#111111), superfícies elevadas (#181818), texto branco (#FFFFFF), texto secundário (#B3B3B3), bordas (#292929) e destaque amarelo (#FFCC00). Priorize fotografia editorial esportiva, bordas retas e movimento discreto.
- Utilize os arquivos oficiais de `logo-svg/` sem modificá-los.

## Tipografia

| Uso | Fonte |
| --- | --- |
| Títulos editoriais e de seção | Barlow Condensed Bold 700 |
| Corpo de texto | Barlow Regular 400 |
| Navegação, botões e nomes de produtos | Barlow Semibold 600 |

- Use os arquivos oficiais do Google Fonts e preserve as licenças SIL OFL de Barlow e Barlow Condensed.
- Centralize as famílias e pesos no CSS. Para voltar a usar a Nasalization no navegador, confirme a licença web e os arquivos autorizados.
- Use títulos de segmento em caixa alta. Centralize tamanhos, cores, espaçamentos em múltiplos de 8 px, botões, campos, filtros, estados ativos e transições em `src/styles.css`. Mantenha os breakpoints agrupados nas regras de mídia.
- Mantenha comprovantes, dados pessoais, arquivos de fonte sem autorização web e documentos privados de licenciamento fora da distribuição pública.

## Catálogo

- A homepage reúne hero panorâmica, sete capas clicáveis e chamada comercial. Os trabalhos reais ficam nas páginas internas, uma URL estática por segmento.
- Mantenha navegação global, menu mobile, pesquisa, filtro por tipo, ampliação integral de mockups e seleção compartilhada para orçamento pelo WhatsApp.
- Use o mesmo cabeçalho e rodapé em todas as rotas. Nas páginas de segmento, apresente breadcrumb, introdução compacta e filtros gerados a partir dos tipos cadastrados. Na galeria, preserve a imagem integral e use amarelo para destacar estados ativos.
- Cada modelo possui página estática própria com imagem ampliável, categoria, seleção e links para trabalhos do mesmo segmento. Mantenha a referência do modelo na mensagem de orçamento.
- Use a imagem de moletom fornecida e aprovada pela LIGA na capa principal e aplique o tratamento monocromático somente nela. Informe separadamente qualquer dúvida sobre licenciamento e obtenha autorização antes de substituir imagens, composição, tipografia ou outros elementos visuais aprovados. Preserve as cores das demais imagens editoriais e dos modelos reais.
- Use “Catálogo” e “Favoritos” nos textos para clientes. Explique que os favoritos podem ser incluídos no pedido de orçamento.
- Preserve os registros e os originais em `produtos/`. Use imagens provisórias licenciadas somente na hero e nas capas ou banners editoriais. Guarde os arquivos em `editorial/`, registre fonte, autoria e condições de uso e centralize os caminhos e textos em `src/editorial.json`.
- Mantenha HTML, CSS, JavaScript e dados locais. Gere `dist/` com `./scripts/build.ps1`. Preserve as cópias recuperáveis da V1 e da V2.0 em `backups/`.
- Mantenha orçamento zero. A publicação autorizada usa GitHub privado, Netlify e Supabase. Alterações na Nuvemshop ficam fora do escopo.
- A compilação inicial usa `src/taxonomy.json` com os segmentos e categorias e começa sem produtos. Mantenha os mockups antigos em arquivos locais, fora de `dist/` e do Supabase.
- Os scripts e o plano do Supabase estão em `supabase/`. Aguarde autorização para aplicar SQL, criar acessos ou enviar imagens no projeto remoto. Mantenha `liga-media` privado e verifique a autorização de uso das imagens editoriais antes da publicação.
