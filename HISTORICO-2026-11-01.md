# Histórico de trabalho — 1 de novembro de 2026

## Ficha de personagem

- Consolidada a ficha completa para uso do jogador e do mestre, mantendo os fluxos existentes de salvamento, estado de alterações pendentes e atualizações em tempo real.
- O mestre passou a editar fichas de jogadores usando o mesmo componente completo da ficha do jogador.
- Removidos os cartões individuais dos atributos e do anel de status; ajustados o posicionamento do círculo, os rótulos e a responsividade.
- Os valores atuais de Vida, Sanidade e Sorte podem ser editados diretamente e ultrapassar o máximo. O arco normal permanece limitado; o excedente é indicado por uma cor mais escura no próprio arco.
- Os botões de aumentar e diminuir respondem à pressão contínua, acelerando a alteração enquanto ficam pressionados. Na ficha completa, foram removidos o contorno e o fundo desses botões.
- As perícias foram ordenadas alfabeticamente e distribuídas em colunas responsivas com Masonry.
- Criada a base pura para atributos derivados em `src/lib/derivedStats.js`. A propriedade `autoCalc` continua desativada por padrão; não foi criada coluna no banco.
- Fichas novas começam com os valores atuais alinhados aos máximos padrão. Alterar um máximo acompanha o valor atual apenas se ele ainda estava cheio; fichas existentes não foram migradas.

## Aplicativo Android

- Adicionado Capacitor 8 e criada a plataforma Android com identificador `com.cosmos.rpg`.
- Configurados os comandos `npm run android:sync` e `npm run android:apk`.
- A imagem fornecida foi aplicada aos ícones Android em diferentes densidades, incluindo variantes adaptativas e redondas. O fundo do ícone adaptativo usa o verde escuro da paleta.
- O projeto foi sincronizado e o APK de depuração foi compilado em:
  `android/app/build/outputs/apk/debug/app-debug.apk`
- O arquivo `android/icon-source.png` preserva a imagem original usada para gerar os ícones.
- Documentados os requisitos e o processo Android no `README.md`.

## Configuração e limitações do APK

- A compilação usa os arquivos web empacotados no APK. Publicar uma versão nova no Vercel não atualiza automaticamente um APK já instalado; é necessário recompilar e redistribuir o APK. Os dados remotos do Supabase continuam chegando normalmente.
- O APK gerado é de depuração. A distribuição regular exige gerar uma versão release e protegê-la com uma chave de assinatura própria.
- O app acessa o Supabase pela internet; não é um aplicativo totalmente offline. A chave usada no cliente deve ser apenas a chave pública `anon`, nunca `service_role`.
- JDK 21, Android Studio e Android SDK Platform 36 foram instalados no ambiente de desenvolvimento.
- Não havia dispositivo ou emulador Android conectado para testar a instalação e execução no aparelho.

## Verificações

- `npm run build` passou.
- `npx cap doctor` reconheceu a plataforma Android como configurada.
- `npm run android:apk` concluiu com `BUILD SUCCESSFUL`.
- O APK foi conferido: rótulo Cosmos, identificador `com.cosmos.rpg`, API alvo 36 e permissão de internet.
- `git diff --check` passou.
- `npm audit --omit=dev` reportou zero vulnerabilidades nas dependências de produção. A auditoria completa reportou 12 vulnerabilidades: 1 baixa, 6 moderadas e 5 altas.
