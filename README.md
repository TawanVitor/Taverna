# 🐙 Taverna RPG — Call of Cthulhu

App de gestão de fichas para Call of Cthulhu 7ª edição.  
Jogadores editam suas fichas em tempo real e o Mestre vê tudo ao vivo.

https://github.com/TawanVitor/Taverna/releases#release-v1.0

---

## Pré-requisitos

- Node.js 22+ instalado (requisito do Capacitor 8)
- Conta gratuita no [Supabase](https://supabase.com)
- Conta gratuita no [Vercel](https://vercel.com) (para publicar)

---

## 1. Configurar o Supabase

1. Crie um projeto no Supabase
2. Vá em **SQL Editor → New Query** e rode o conteúdo de `supabase_schema.sql`
3. Para habilitar Mesas e Diários de campanha, execute `supabase/migrations/20261205195000_campaign_diary.sql`, `supabase/migrations/20261206170500_create_diary_rpc.sql`, `supabase/migrations/20261206171000_create_diary_content_rpcs.sql`, `supabase/migrations/20261206174000_diary_blocknote_content.sql`, `supabase/migrations/20261206182100_diary_cover_image.sql` e `supabase/migrations/20261206183000_diary_tree_ordering.sql` no **SQL Editor**, nessa ordem. Se as anteriores já foram aplicadas, execute somente as que ainda faltam, mantendo essa ordem.
4. Vá em **Project Settings → API** e copie:
   - `Project URL`
   - `anon public key`

### Notificações push no Android

O app usa Firebase Cloud Messaging (FCM) para enviar notificações mesmo quando está fechado. O arquivo `android/app/google-services.json` é local e ignorado pelo Git; nunca o versione.

1. No Firebase, cadastre o app Android com o pacote `com.cosmos.rpg` e coloque o arquivo `google-services.json` em `android/app/`.
2. No Supabase **SQL Editor**, execute `supabase/migrations/20261102155000_push_notifications.sql` no projeto existente. As tabelas de tokens ficam protegidas por RLS e só são acessadas pela Edge Function.
3. Crie uma chave de conta de serviço Firebase com a permissão **Firebase Cloud Messaging API Admin**. Guarde o JSON em local seguro.
4. Implante `supabase/functions/notifications` com o Supabase CLI:

   ```bash
   supabase login
   supabase link --project-ref SEU_PROJECT_REF
   supabase functions deploy notifications --no-verify-jwt
   ```

   A função valida tokens de usuário por conta própria. No Supabase **Edge Functions → Secrets**, configure `FIREBASE_SERVICE_ACCOUNT` com o JSON da conta de serviço e `GITHUB_RELEASE_SECRET` com uma senha aleatória forte. Não coloque esses valores no repositório, APK, chat ou frontend.
5. Em GitHub **Settings → Secrets and variables → Actions**, crie a variável `SUPABASE_URL` com a URL do projeto Supabase e os segredos `SUPABASE_ANON_KEY` (chave pública `anon`) e `NOTIFICATIONS_RELEASE_SECRET` (mesmo valor de `GITHUB_RELEASE_SECRET`).
6. Gere um novo APK, instale-o e aceite a permissão de notificações. Ao registrar o dispositivo, a conta recebe uma notificação de boas-vindas uma única vez.

Depois da configuração, o app notifica mestres quando jogadores entram ou alteram fichas; jogadores quando o mestre altera fichas ou configurações da campanha; e todos os dispositivos registrados em uma nova GitHub Release publicada. Para enviar um aviso geral manualmente, use **Actions → Notify Cosmos release → Run workflow** no GitHub e informe título, mensagem e link opcional. O fluxo usa os secrets configurados no repositório; eles não precisam ser copiados nem compartilhados.

---

## 2. Configurar o projeto local

```bash
# Clone ou baixe o projeto
cd taverna-rpg

# Instale as dependências
npm install

# Crie o arquivo de variáveis de ambiente
cp .env.example .env
```

Edite o `.env` com suas chaves:

```
VITE_SUPABASE_URL=https://SEU-PROJETO.supabase.co
VITE_SUPABASE_ANON_KEY=sua-chave-anon-aqui
```

---

## 3. Rodar localmente

```bash
npm run dev
```

Acesse `http://localhost:5173`

### Testar o Diário de campanha

1. Aplique as migrações do Diário no Supabase, incluindo `supabase/migrations/20261206182100_diary_cover_image.sql` e `supabase/migrations/20261206183000_diary_tree_ordering.sql`.
2. Entre com uma conta de mestre, crie um diário, depois crie uma pasta e uma página com texto formatado e imagens.
3. Libere a página e copie o código. Em outro navegador ou sessão com uma segunda conta, entre pelo mesmo campo de código do Lobby.
4. Confirme que a novidade abre sobre o Diário, que rascunhos não aparecem e que anotações, tags e marca-textos de um jogador não aparecem para o outro.
5. Teste o voltar do navegador e do Android entre páginas, pastas, ficha/diário e Lobby; a interface não deve exibir setas de voltar.

---

## 4. Publicar no Vercel

```bash
# Inicializar git e subir para GitHub
git init
git add .
git commit -m "primeiro commit"
git remote add origin https://github.com/SEU-USUARIO/taverna-rpg.git
git push -u origin main
```

No Vercel:
1. Importe o repositório
2. Adicione as variáveis de ambiente (as mesmas do `.env`)
3. Clique em Deploy

---

## 5. Gerar APK Android

O app usa Capacitor para empacotar a versão web. Para compilar, instale o JDK 21 e o Android Studio com o Android SDK Platform 36 e Build-Tools. Configure `JAVA_HOME` e `ANDROID_HOME` para as instalações correspondentes.

Preencha o `.env` com `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` antes do build. Essas variáveis são incorporadas ao APK durante a compilação; use somente a chave pública `anon`, nunca a `service_role`.

```bash
npm install
npm run android:apk
```

O APK de depuração será gerado em `android/app/build/outputs/apk/debug/app-debug.apk`. Para abrir o projeto nativo no Android Studio, use `npx cap open android`. Depois de alterar o código web, execute `npm run android:sync` antes de compilar novamente.

### APK de release assinado

A chave de release deve permanecer fora do repositório. Crie-a interativamente com o `keytool` e mantenha uma cópia segura do arquivo `.jks`; nunca versione a chave ou suas senhas. O arquivo local `android/keystore.properties` contém os campos `storeFile`, `storePassword`, `keyAlias` e `keyPassword`. Preencha os dois valores de senha localmente; o arquivo está ignorado pelo Git.

Com as propriedades preenchidas, gere o APK assinado:

```bash
npm run android:release
```

O arquivo será gerado em `android/app/build/outputs/apk/release/app-release.apk`. O build de release falha se `keystore.properties` estiver ausente ou se os campos estiverem vazios ou ainda usarem os placeholders.

O `versionCode` deve ser incrementado em 1 a cada APK distribuído, e o `versionName` deve refletir a versão legível correspondente. O release inicial desta configuração usa `versionCode` 2 e `versionName` 1.0.1. Quem instalou anteriormente um APK de depuração precisa desinstalá-lo uma vez antes de instalar este release, pois a assinatura é diferente; releases futuros com a mesma chave poderão atualizar a instalação.

Consulte [RELEASES.md](./RELEASES.md) para o checklist de publicação e testes no celular.

### App conectado ao site e publicação de atualizações

O Capacitor abre `https://cosmoscoc.vercel.app` no app. Mudanças web chegam pela publicação na Vercel, sem reinstalar o APK; gere um novo APK quando houver mudanças nativas, como ícone, permissões, plugins ou configuração do Capacitor. `webDir` permanece `dist`, e `public/offline.html` é a página local de erro quando o site não pode ser carregado. A documentação do Capacitor classifica `server.url` como opção para live reload, não para produção; esta configuração a usa intencionalmente para carregar o site publicado.

O app nativo consulta `public/version.json` ao iniciar. `latest` é o `versionCode` mais recente, `minimo` é o menor `versionCode` permitido, `versionName` é a versão legível e `apkUrl` aponta para o APK. O manifesto atual usa `latest` 2 e `minimo` 2. Para publicar uma atualização:

1. Incremente `versionCode` em `android/app/build.gradle` e atualize `versionName`.
2. Gere o release com `npm run android:release`.
3. Crie uma GitHub Release pública e anexe o APK com o nome exato `app-release.apk`.
4. Atualize `public/version.json`: defina `latest` como o novo `versionCode`, ajuste `minimo` quando for necessário bloquear versões antigas, atualize `versionName` e mantenha `apkUrl` como `https://github.com/TawanVitor/Taverna/releases/latest/download/app-release.apk`.
5. Faça push dessas mudanças para a branch publicada na Vercel e aguarde o deploy. Publique o APK na GitHub Release antes de publicar o novo manifesto, para que o link de download já esteja disponível quando o aviso aparecer.

Antes de testar o APK, publique na Vercel (`git push`) as mudanças web e o `public/version.json`; o app carrega o site ao vivo, e testar antes do deploy não exercita o código/manifesto atualizados.

---

## Estrutura de arquivos

```
src/
  lib/
    supabase.js          ← cliente Supabase
    AuthContext.jsx      ← estado de autenticação global
    characterFields.js   ← definição de todos os campos da ficha CoC
  components/
    Toast.jsx            ← notificações
    RichTextEditor.jsx   ← editor BlockNote do Diário
    CosmosEye.jsx        ← olho decorativo do Diário
  pages/
    LoginPage.jsx        ← tela de login/cadastro
    LobbyPage.jsx        ← lista e criação de campanhas
    PlayerPage.jsx       ← ficha completa do jogador
    MasterPage.jsx       ← visão do mestre (todos os jogadores)
    DiaryMasterPage.jsx  ← organização e publicação do Diário
    DiaryPlayerPage.jsx  ← leitura, anotações e marcações pessoais
  styles/
    global.css           ← tema gótico escuro
  App.jsx                ← roteador entre páginas
  main.jsx               ← entrada da aplicação
```

---

## Como funciona o realtime

O Supabase Realtime usa WebSockets para ouvir mudanças no banco.

- **Jogador edita** a ficha → salva no Supabase
- **Mestre vê** a atualização automaticamente sem recarregar a página
- **Mestre pode ver** características, perícias e status de todos

---

## Telas do app

| Tela | Quem vê | O que faz |
|------|---------|-----------|
| Login | Todos | Criar conta / entrar |
| Lobby | Todos | Ver campanhas, criar, entrar com código |
| Ficha (Jogador) | Jogador | Editar status, características e perícias |
| Visão do Mestre | Mestre | Ver todos os investigadores em tempo real |
| Diário (Mestre) | Mestre | Organizar páginas e imagens em pastas, formatar texto e liberar/ocultar informações |
| Diário (Jogador) | Jogador | Ler conteúdo liberado, receber novidades ao vivo e criar anotações, tags e marca-textos privados |
