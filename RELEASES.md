# Checklist de releases do Cosmos

## Decidir se precisa de APK

- **Mudou só o site** (telas, CSS, JavaScript ou banco compatível): faça `git push`. Os usuários recebem as mudanças pelo site ao vivo; **não gere APK novo**.
- **Mudou a parte nativa** (ícone, nome, permissões, plugin ou configuração do Capacitor): siga o processo abaixo.

## Publicar uma atualização nativa

1. Incremente `versionCode` em `android/app/build.gradle` e atualize `versionName`.
2. Gere o APK assinado com `npm run android:release`.
3. Confira a assinatura, o pacote `com.cosmos.rpg` e a versão do APK.
4. Anexe o APK a uma GitHub Release pública com o nome definido em `public/version.json` em `apkUrl` (por exemplo, `cosmos-1.0.1.apk`).
5. Atualize `public/version.json`: `latest` deve ser o novo `versionCode`, `versionName` deve corresponder e `apkUrl` deve apontar para o asset publicado. Aumente `minimo` somente quando for necessário bloquear versões antigas.
6. Faça `git push` do manifesto atualizado para publicar na Vercel. Publique o asset da GitHub Release antes de publicar o novo manifesto.

Se uma mudança incompatível impedir o uso de APKs antigos, aumente também `minimo` para o menor `versionCode` que ainda pode ser usado. Se a mudança for compatível, mantenha o mínimo existente.

## Segurança e compatibilidade

- Nunca perca o keystore de release e mantenha uma cópia de segurança protegida.
- Nunca compile um release com outra chave: as atualizações precisam usar o mesmo keystore e alias.
- Não adicione senhas ou o arquivo `.jks` ao Git. `android/keystore.properties` e keystores são ignorados pelo Git.
- No Supabase, prefira adicionar colunas. Evite renomear ou apagar colunas usadas por versões de app instaladas.

## Roteiro de teste no celular

1. Ative a depuração USB nas opções de desenvolvedor e conecte o aparelho ao computador.
2. Se o APK de depuração estiver instalado, remova-o uma vez, pois a chave de assinatura mudou:

   ```bash
   adb uninstall com.cosmos.rpg
   ```

3. Instale o APK de release:

   ```bash
   adb install -r caminho/para/cosmos-1.0.1.apk
   ```

4. Abra o Cosmos, faça login, abra uma ficha e salve uma alteração. Confirme em outro aparelho que a atualização em tempo real chegou.
5. Ative o modo avião e abra/recarregue o app para verificar a página offline. Desative o modo avião ao terminar.
6. Para testar o aviso de nova versão, publique temporariamente um `latest` maior que o `versionCode` instalado em `version.json` e faça push para a Vercel. Confirme que a faixa aparece; restaure o manifesto para a versão real depois do teste.
