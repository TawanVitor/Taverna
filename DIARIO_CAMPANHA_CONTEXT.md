# Contexto: mesas e diários de campanha no Cosmos

## Tipos de espaço

O mestre pode criar uma **Mesa** ou um **Diário de campanha**. Os dois usam o campo de código já existente na página inicial. Um registro central de convites associa cada código ao tipo e ao destino; após validar o código, o servidor encaminha a pessoa para o espaço correspondente.

- **Mesa:** mantém as ferramentas atuais de RPG e fichas de personagem.
- **Diário:** funciona com qualquer sistema e organiza o material em pastas e páginas.

## Diário e publicação

O mestre pode criar pastas e páginas com texto formatado e imagens. O editor deve oferecer formatação como negrito, itálico, sublinhado, cor do texto e listas. Imagens permitidas são imagens; outros tipos de arquivo não fazem parte do escopo atual.

As páginas começam como rascunho e só aparecem aos jogadores quando o mestre as publica. A visibilidade precisa ser imposta pelo banco e pelo armazenamento, não apenas pela interface.

Na organização do mestre, o Diário sempre apresenta uma raiz visual com um botão `+` para criar uma página de texto ou subpasta. A raiz é atualmente virtual (não é uma pasta persistida); manter essa representação desacoplada permite mudar a regra de inicialização no futuro.

## Experiência dos jogadores

- A página inicial do diário usa um painel responsivo com a capa e a árvore de pastas à esquerda; no desktop, o olho do Cosmos, as páginas recentes e dicas ficam à direita. Em telas pequenas, o olho aparece acima da capa e da árvore.
- O mestre pode definir uma capa enviando uma imagem ou escolhendo uma imagem já anexada a uma página. A capa é privada no Storage e só pode ser vista por membros do diário.
- A lista de páginas recentes mostra pequenas prévias das imagens publicadas mais recentemente.
- A árvore do jogador mostra a indentação das subpastas e páginas; a árvore do mestre mantém ações para criar páginas e pastas.
- Jogadores veem somente pastas e páginas publicadas.
- A navegação entre Lobby, espaços, pastas e páginas acompanha o histórico do navegador; o botão voltar do Android usa o mesmo histórico. Não exibir setas de voltar na interface.
- Ao publicar uma nova informação, ela abre em um pop-up completo por cima do diário. O conteúdo e a posição da tela ao fundo devem continuar preservados para que o jogador possa retomar de onde estava.
- Jogadores podem criar anotações e tags pessoais por página e destacar trechos com marca-texto. Essas marcações são privadas e não alteram o conteúdo original do mestre.

## Persistência e compatibilidade

O diário é um módulo separado da ficha atual. Os fluxos existentes de mesa e personagens devem continuar funcionando. A autenticação atual do Cosmos usa contas; o recurso deve respeitar a identidade autenticada para separar as anotações e tags de cada jogador.

## Árvore de pastas

As árvores do mestre e do jogador usam React Arborist e os tokens de cor do tema Cosmos. O mestre pode reordenar páginas e pastas por arrastar e soltar; movimentos para dentro de páginas e ciclos de pastas são bloqueados. Jogadores podem navegar pela mesma hierarquia, mas não reorganizá-la.

A ordem é persistida em `sort_order` nas tabelas `diary_folders` e `diary_pages`. Aplicar `20261206183000_diary_tree_ordering.sql` depois da migração da capa para habilitar a ordenação.

## Editor rico

O editor do mestre usa BlockNote, com interface em português e tema visual do Cosmos. O formato nativo em blocos é salvo em `diary_pages.content_blocks`; `content_html` continua sendo atualizado como HTML sanitizado para a leitura e as marcações dos jogadores. Páginas antigas sem `content_blocks` são importadas a partir de `content_html` na abertura.

Aplicar também a migração `20261206174000_diary_blocknote_content.sql` antes de salvar páginas com a nova versão. O envio e a remoção de imagens continuam usando o fluxo existente de armazenamento do Diário.

A migração `20261206182100_diary_cover_image.sql` adiciona o campo de capa e atualiza as permissões de Storage para permitir o upload e a leitura segura da capa.
