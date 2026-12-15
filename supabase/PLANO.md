# Integração do catálogo LIGA

O catálogo local gera a home e sete páginas de segmento com 26 categorias. As galerias começam vazias. `produtos/` e a compilação anterior em `backups/dist-com-mockups/` ficam locais. A configuração da Netlify publica somente `dist/`, gerado pelo Node em ambiente limpo.

## 1. Base e acesso inicial após aprovação

1. No painel do projeto Supabase, abra **SQL Editor → New query**. Cole o conteúdo de `001_catalog.sql` e clique em **Run**. O script cria as tabelas com as regras de segurança em uma única transação. Ele é uma migração para rodar uma vez.
2. Em **Authentication**, desative o cadastro de novos usuários, mantenha somente os provedores necessários e deixe desativado o login anônimo. Em **Authentication → Users**, crie pelo painel a conta inicial de quem vai administrar a LIGA. Use uma senha forte definida privadamente. Copie o **User UID** que aparece na lista.
3. Abra outra consulta com `002_authorize_admin.sql`, substitua o UUID de zeros pelo **User UID** e execute. Criar uma conta não concede acesso ao catálogo administrativo. A autorização depende dessa lista privada, que o painel do catálogo não poderá editar. Para revogar, retire o UID da lista privada em uma etapa assistida.
4. Em **Storage → New bucket**, crie `liga-media` como **privado**, com limite inicial de **5 MB por arquivo** e tipos permitidos `image/webp`, `image/jpeg`, `image/png` e `image/avif`. As políticas do script usam esse nome exato. As imagens seguem a publicação do segmento, categoria, produto ou banner ao qual estão vinculadas.
5. Execute `003_taxonomy.sql`. Ele só insere os sete segmentos e as 26 categorias existentes. Pode ser reaplicado sem sobrescrever alterações manuais. Produtos, imagens e banners continuam vazios no banco nesta fase. Hero, capas e banners atuais continuam disponíveis a partir dos arquivos locais.

## 2. Painel administrativo

A primeira interface está em `/admin/index.html`, servida na prévia local em `http://127.0.0.1:4173/admin/index.html`. Antes de enviar o primeiro convite:

1. Aplicar `004_admin_session.sql` no projeto remoto após autorização. A função verifica a conta autenticada sem expor a lista privada de administradores. Visitantes não podem executá-la.
2. Em **Authentication → URL Configuration**, adicionar exatamente `http://127.0.0.1:4173/admin/index.html` aos **Redirect URLs**. Para o convite, usar esse mesmo endereço como destino. Se o formulário de convite usar apenas a **Site URL**, conferir o endereço atual e ajustar o destino de teste antes de disparar o e-mail.
3. Convidar a pessoa pelo painel do Supabase e autorizar o **User UID** com `002_authorize_admin.sql`. Confirmar a autorização antes de a pessoa abrir o link. Abrir o link no mesmo computador em que roda a prévia. Depois que a pessoa definir a senha, testar entrada, saída e recuperação.
4. Antes de uma futura publicação, configurar o endereço HTTPS definitivo do painel e revisar as URLs de redirecionamento. Remover a URL local quando ela não for mais usada.

O catálogo público e o painel usam estilos separados. A tela local de login existe, mas o acesso depende da função e da autorização no projeto remoto. Os módulos de gerenciamento abaixo fazem parte das próximas entregas.

- Criar uma área separada do catálogo. A entrada será por e-mail e senha com Supabase Auth, seguida da verificação de acesso. O aplicativo usará a URL do projeto e a chave publicável. O banco e o Storage aplicarão as permissões independentemente do que estiver visível na tela.
- Organizar o painel por **Segmentos**, **Categorias**, **Produtos** e **Imagens da página**. Permitir ordenar com botões de subir/descer, editar rascunhos, publicar, ocultar e excluir com confirmação. Cada produto terá uma galeria ordenável e uma foto principal. As capas das linhas, o banner de cada segmento e a Hero terão campos independentes.
- Otimizar fotos no navegador antes do envio. Gerar uma imagem WebP para detalhe (até 1.600 px no lado maior) e uma miniatura (até 560 px), mantendo a proporção e validando o tamanho. Se o navegador não conseguir gerar WebP, usar JPEG. Exibir a prévia e o tamanho antes de enviar. Gravar os arquivos no bucket privado e vincular os caminhos ao rascunho. Em caso de erro parcial, permitir repetir a operação sem duplicar o item e limpar apenas os arquivos recém-enviados que ficaram sem vínculo.
- Validar categoria, arquivo e foto principal antes de publicar. Testar com uma conta autorizada, uma conta autenticada sem autorização e um visitante. Confirmar também que ocultar uma categoria, produto ou segmento bloqueia a leitura correspondente.

## 3. Conectar a leitura pública e verificar publicação

- Testar o adaptador `read-catalog.mjs` com a chave publicável e dados de demonstração temporários em ambiente controlado. O catálogo real permanece vazio até o cadastro autorizado. O adaptador desta etapa lê metadados e não é chamado pela prévia.
- Conectar busca, filtros e Favoritos ao catálogo publicado. Preservar o desenho atual das páginas e os identificadores nas referências do WhatsApp. Para segmentos e modelos cadastrados depois do build, preparar rotas carregadas por dados em tempo de navegação, com regras de rota da Netlify. Testar abertura direta e retorno pelo navegador.
- Ler as imagens do bucket privado via cliente ou URLs assinadas de curta duração. Uma URL assinada emitida enquanto a imagem está publicada continua válida até expirar. Se for necessário revogar acesso a cada pedido, priorizar leitura autenticada pelo cliente sujeita às políticas, sem URLs reutilizáveis. Não embutir as mídias gerenciadas em builds estáticos permanentes, pois ocultá-las no Supabase não removeria cópias já distribuídas.
- Antes de uma futura publicação, confirmar a origem e a autorização de uso comercial da Hero fornecida pelo usuário. Para as sete capas geradas, revisar os termos aplicáveis e verificar marcas ou semelhanças indevidas. A documentação em `editorial/SOURCES.md` registra a procedência conhecida, mas não comprova a licença da Hero fornecida. Se a autorização de qualquer imagem ficar pendente, substituir a imagem antes de publicar. Revisar também as cotas gratuitas vigentes.

Nenhuma destas etapas aplica uma alteração remota automaticamente. O script ativo de build não envia arquivos, consulta contas ou publica o site.
