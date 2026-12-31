# Avisos do Followw

Os avisos aparecem num diálogo na área logada, um por vez, só para quem está na lista deles. Não há
painel: a publicação é feita direto no Redis de `REDIS_URL`.

| Chave                             | Tipo   | Conteúdo                                                       |
| --------------------------------- | ------ | -------------------------------------------------------------- |
| `followw:announcements`           | string | JSON com a lista de avisos publicados, na ordem de exibição    |
| `followw:announcements:<id>:users`| set    | `users.id` de quem deve receber o aviso                        |
| `followw:announcements:<id>:read` | set    | `users.id` de quem já leu; gravado pela API                    |

`GET /announcements` devolve os avisos que têm o usuário em `users` e não em `read`. Fechar o aviso
chama `POST /announcements/{id}/read`, então a leitura vale para todos os aparelhos. O app reaproveita
a lista por 15 minutos.

## Publicar

Grave primeiro os destinatários e depois o conteúdo. O `SET` substitui a lista inteira: inclua os
avisos que continuam no ar.

```bash
redis-cli SADD followw:announcements:wrapped-2026:users <users.id> <users.id>
redis-cli SET followw:announcements '[{"id":"wrapped-2026","title":"Seu Wrapped chegou!","message":"Abra o Início para ver.","media":{"type":"image","url":"https://exemplo.com/capa.webp","alt":"Capa do Wrapped"}}]'
```

- `id`: letras minúsculas, números e hífens, até 100 caracteres.
- `title`: até 120 caracteres. `message`: markdown, até 2.000. No JSON, separe parágrafos
  com `\n\n`. HTML é ignorado, e links para caminhos do site fecham o aviso ao navegar.
- `media` (opcional): `type` `image` ou `video`, `url` `https://` ou caminho do site (`/avisos/a.mp4`)
  e `alt` com a descrição. O vídeo toca sozinho, sem som e em repetição, exceto para quem pede menos
  movimento no sistema.

- `buttons` (opcional): de 1 a 3 botões, na ordem de exibição; o último ganha destaque. Cada um tem
  `label` (até 40 caracteres) e, se for um link, `url` `https://` ou caminho do site (`/wrapped`).
  Sem `buttons`, aparece só o "Entendi". Todo botão fecha o aviso e o marca como lido. Links para
  fora do Followw abrem em nova aba e ganham o ícone de link externo automaticamente.

```json
"buttons": [{ "label": "Agora não" }, { "label": "Ver Wrapped", "url": "/wrapped" }]
```

Itens inválidos ou com `id` repetido são ignorados, com o log `announcements.invalid`.

Para mostrar de novo a quem já leu, use um `id` novo ou apague a lista `read`. Ao encerrar um aviso,
tire-o do JSON e apague as duas listas dele.

## Boas-vindas

O aviso de `id` `welcome` é endereçado pela API: enquanto estiver publicado, quem se registra pela
primeira vez entra na lista dele no login. Contas já registradas não recebem. Quem exclui os dados sai
das listas dos avisos publicados e, se voltar, recebe as boas-vindas de novo.

Sem Redis, o login segue normalmente e nenhum aviso aparece.
