# Especificação de Segurança — Yuki (Firestore)

Este documento resume as invariantes de segurança aplicadas às regras do Firestore (`firestore.rules`) e os cenários de ataque que elas bloqueiam.

## Invariantes de Dados

1. **Negar tudo por padrão (`default-deny`)**: qualquer coleção fora das 8 mapeadas em `firebase-blueprint.json` é bloqueada para leitura e escrita.
2. **Isolamento de PII**: o e-mail do usuário fica isolado em `/users/{uid}/private/info`, acessível apenas pelo próprio dono (`uid`) ou pelo Admin Global verificado.
3. **Admin Global verificado**: apenas `justme.justmine.mejust@gmail.com` com `email_verified == true` tem privilégios de administração.
4. **Sem auto-promoção**: um usuário novo não consegue criar o próprio perfil como `role: 'admin'` ou `status: 'approved'` (exceto se for o Admin Global ou resgatar um convite válido de forma atômica via `getAfter` + `existsAfter`).
5. **Timestamps do servidor**: `createdAt`, `updatedAt`, `usedAt` e `joinedAt` exigem `request.time` (`serverTimestamp()`), impedindo falsificação de datas pelo cliente.
6. **Campos imutáveis e sem campos fantasmas**: toda escrita usa `hasAll` + `hasOnly` e toda atualização usa `diff().affectedKeys().hasOnly(...)`.
7. **Consultas `list` protegidas no servidor**: regras `allow list` validam `resource.data` ou vínculo com sala/convite — nunca confiam em filtros do cliente.

## Cenários Bloqueados ("Dirty Dozen")

1. Criar `/users/{outroUid}` tentando se passar por outra pessoa → `PERMISSION_DENIED`.
2. Criar `/users/{uid}` com `role: "admin"` ou `status: "approved"` sem ser o Admin Global nem ter convite válido → `PERMISSION_DENIED`.
3. Atualizar o próprio `/users/{uid}` adicionando campo fantasma (`isVerified: true`) → `PERMISSION_DENIED`.
4. Atualizar o próprio `/users/{uid}` mudando `status: "approved"` ou reduzindo `packetsToday` no mesmo dia → `PERMISSION_DENIED`.
5. Ler `/users/{outroUid}/private/info` para tentar coletar o e-mail de outro usuário → `PERMISSION_DENIED`.
6. Autenticar com e-mail igual ao do Admin mas `email_verified: false` (Email Spoofing) → `PERMISSION_DENIED`.
7. Resgatar um convite incrementando `usedCount` sem criar atomicamente `/invites/{code}/uses/{uid}` → `PERMISSION_DENIED`.
8. Enviar pacote `admin_notice` em uma sala sem ser Admin Global → `PERMISSION_DENIED`.
9. Enviar pacote com `payload` maior que `8192` caracteres (ex.: imagem base64) → `PERMISSION_DENIED`.
10. Enviar `id` de documento inválido ou com 1 KB de caracteres aleatórios → `PERMISSION_DENIED`.
11. Alterar um pacote já criado (`update` em `/rooms/{roomId}/packets/{packetId}`) → `PERMISSION_DENIED`.
12. Listar todos os documentos de `/users` ou `/invites` sem ser Admin Global ou dono → `PERMISSION_DENIED`.
