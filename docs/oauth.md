# OAuth no Followw UnB
O protocolo segue o **OAuth 2.1** (*Authorization Code* com **PKCE S256** obrigatório).

## Como funciona

O fluxo conecta três partes: o **seu aplicativo**, o **Followw** (tela de consentimento e API) e o **estudante**.

1. **Cadastro:** O usuário registra sua aplicação em [followw.app/developers](https://followw.app/developers) e recebe um `client_id` (e um `client_secret`, se for confidencial).
2. **Consentimento:** O app redireciona o desenvolvedor para `https://followw.app/autorizar` informando os escopos desejados e um desafio PKCE.
3. **Código temporário:** Se houver a aprovação do usuário, o Followw redirecionará de volta para a `redirect_uri` com um `code` de uso único.
4. **Tokens:** O app troca o `code` em `POST https://api.followw.app/oauth/token` por um `access_token` e um `refresh_token`.
5. **Chamadas à API:** O app envia `Authorization: Bearer <access_token>` nas rotas autorizadas e renova o acesso quando o token expirar.

### Tipos de aplicação

| Tipo | Quando usar | Autenticação em `/oauth/token` |
| --- | --- | --- |
| **Confidencial** | Backends e servidores capazes de proteger um segredo | `client_secret` (formulário ou HTTP Basic) |
| **Pública** | SPAs, apps mobile, desktop ou CLIs | Prova **DPoP** (`ES256`) no cabeçalho `DPoP` |

### Como as credenciais são protegidas

O Followw não armazena senhas do SIGAA no banco de dados. Ao aprovar o acesso, a credencial é cifrada com uma chave que só a API conhece e embarcada nos tokens entregues ao aplicativo — que os carrega de forma opaca, sem conseguir lê-los.

Cada autorização fica registrada no banco. Se o estudante revogar o app em [followw.app/configuracoes](https://followw.app/configuracoes) (ou se a aplicação for excluída), todos os tokens são invalidados imediatamente.

---

## Como implementar

### Cadastre a aplicação

Acesse [followw.app/developers](https://followw.app/developers) com sua conta Followw e crie uma aplicação informando nome, tipo (pública ou confidencial) e as `redirect_uri` permitidas.

Regras para `redirect_uri`:
- **HTTPS obrigatório**, exceto para loopback local (`http://localhost`, `http://127.0.0.1` e `http://[::1]`).
- **Esquemas customizados** (ex.: `meuapp://callback`) são aceitos apenas em aplicações **públicas**.
- Não são permitidos wildcards (`*`), fragmentos (`#`) nem os parâmetros reservados `code`, `error` e `state`.
- A comparação na autorização é exata.

###  Redirecionamento para a autorização

É gerado um `state` aleatório (proteção contra CSRF) e um par PKCE: um `code_verifier` aleatório (43 a 128 caracteres `[A-Za-z0-9._~-]`) e o `code_challenge` correspondente (`BASE64URL(SHA256(code_verifier))`, sem `=`).

Seu app redireciona o navegador para:

```text
https://followw.app/autorizar
  ?response_type=code
  &client_id=flw_app_...
  &redirect_uri=https://seuapp.com/callback
  &scope=profile:read%20classrooms:read
  &state=VALOR_ALEATORIO
  &code_challenge=DESAFIO_S256
  &code_challenge_method=S256
```

Ao final, o Followw redireciona para `redirect_uri`:
- **Aprovado:** `?code=...&state=...`
- **Recusado:** `?error=access_denied&state=...`

Sua aplicação deve validar se o `state` retornado é idêntico ao que foi antes gerado para prosseguir.

### Troque o código por tokens

Sua aplicação envia um `POST` em `application/x-www-form-urlencoded` para `https://api.followw.app/oauth/token`:

```bash
curl -X POST https://api.followw.app/oauth/token \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "grant_type=authorization_code" \
  -d "client_id=flw_app_..." \
  -d "client_secret=flw_sec_..." \
  -d "code=CODIGO_RECEBIDO" \
  -d "redirect_uri=https://seuapp.com/callback" \
  -d "code_verifier=VERIFIER_ORIGINAL"
```

- **Clientes confidenciais** podem enviar `client_secret` no corpo ou via `Authorization: Basic` (nunca nos dois ao mesmo tempo).
- **Clientes públicos** omitem `client_secret` e enviam o cabeçalho `DPoP` (veja abaixo).

Resposta de sucesso (`200 OK`):

```json
{
  "access_token": "...",
  "token_type": "Bearer",
  "expires_in": 2400,
  "scope": "classrooms:read profile:read",
  "refresh_token": "..."
}
```

### Prova DPoP (apenas clientes públicos)

Para evitar o uso indevido de tokens roubados sem segredo no servidor, clientes públicos precisam ter assinados um JWT efêmero com uma chave **EC P-256 (`ES256`)** gerada na instalação do app, e essa chave deve ser enviada no cabeçalho `DPoP` em toda chamada a `POST /oauth/token`.

- **Header:** `typ: "dpop+jwt"`, `alg: "ES256"` e `jwk` contendo apenas a chave **pública** (`kty: "EC"`, `crv: "P-256"`, `x`, `y` — sem o campo `d`).
- **Payload:**
  - `htm`: `"POST"`
  - `htu`: `"https://api.followw.app/oauth/token"` (sem query nem fragmento)
  - `jti`: identificador único por requisição (até 128 caracteres; não pode ser reutilizado)
  - `iat`: timestamp Unix atual em segundos (janela de 5 minutos)

A mesma chave pública fica vinculada à concessão e deve ser usada nas renovações futuras.

### Consuma a API

Sua aplicação deve enviar o `access_token` no cabeçalho `Authorization`:

```js
const response = await fetch("https://api.followw.app/me", {
  headers: { Authorization: `Bearer ${accessToken}` },
  credentials: "omit", // obrigatório em navegadores (SPAs)
});
```

Cada operação delegável na aba **Referência da API** declara seu escopo em `x-oauth-scope`. Campos pertencentes a escopos não concedidos são omitidos da resposta.

### Renove o acesso

Quando o `access_token` expirar (40 minutos), deve-se solicitar um novo enviando o `refresh_token`:

```bash
curl -X POST https://api.followw.app/oauth/token \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "grant_type=refresh_token" \
  -d "client_id=flw_app_..." \
  -d "client_secret=flw_sec_..." \
  -d "refresh_token=REFRESH_TOKEN"
```

- Clientes públicos enviam uma nova prova `DPoP` assinada com a **mesma chave** usada na troca inicial.
- A resposta traz o novo `access_token` (o `refresh_token` continua sendo o mesmo, com validade estendida por mais 14 dias).
- A renovação autentica novamente no SIGAA e agenda a sincronização dos dados da conta em segundo plano.

---

## Escopos

O escopo `profile:read` é sempre concedido automaticamente. Escopos com dependência exigem que o escopo pai também seja incluído no parâmetro `scope` (separado por espaços), caso contrário a API retorna `invalid_scope`.

| Escopo | Nível | Requer | O que permite |
| --- | --- | --- | --- |
| `profile:read` | Baixo | — | Ler nome, matrícula, foto e curso |
| `profile:write` | Alto | `profile:read` | Editar foto e bio no SIGAA |
| `classrooms:read` | Médio | — | Ler turmas atuais e horários das aulas |
| `classrooms.history:read` | Médio | `classrooms:read` | Consultar turmas de semestres anteriores |
| `grades:read` | Alto | `classrooms:read` | Ler menções de todas as turmas, IRA e MP |
| `classrooms.members:read` | Alto | `classrooms:read` | Ver participantes das turmas e dados de contato |
| `classrooms.frequency:read` | Baixo | `classrooms:read` | Ler frequência e marcações pessoais |
| `classrooms.frequency:write` | Baixo | `classrooms.frequency:read` | Alterar marcações pessoais de frequência |
| `classrooms.posts:read` | Médio | `classrooms:read` | Ler posts e baixar materiais das turmas |
| `transcript:read` | Alto | — | Baixar o histórico acadêmico completo |
| `ru:read` | Médio | — | Consultar saldo e extrato do RU |
| `internships:read` | Baixo | — | Consultar ofertas de estágio |

Só são pedidos escopos estritamente necessários: o nível de sensibilidade é exibido ao estudante na tela de consentimento.

---

## Questões importantes

### Limites e validades

| Item | Valor |
| --- | --- |
| Aplicações por conta | Até 10 |
| `redirect_uri` por aplicação | Até 5 |
| Validade do pedido de consentimento | 10 minutos |
| Validade do `code` de autorização | 5 minutos (uso único; consumido mesmo em erro) |
| Validade do `access_token` | 40 minutos |
| Validade do `refresh_token` | 14 dias (estendidos a cada renovação) |
| Validade da prova DPoP | 5 minutos (`jti` de uso único) |

### CORS em aplicações no navegador

A API aceita chamadas OAuth de qualquer origem externa desde que a requisição **não envie cookies** (`credentials: "omit"`). Os cabeçalhos liberados no CORS OAuth são `Authorization`, `DPoP`, `Content-Type` e `Cache-Control`.

### Erros comuns

As rotas do protocolo respondem no formato `{"error": "<codigo>"}` sem cache (`Cache-Control: no-store`):

| Status | Código | Causa comum |
| --- | --- | --- |
| `400` | `invalid_request` | Parâmetros ausentes, malformados ou repetidos |
| `400` | `invalid_scope` | Escopo desconhecido ou dependência ausente |
| `400` | `invalid_grant` | `code` ou `refresh_token` inválido, expirado, revogado ou `code_verifier` incorreto |
| `400` | `invalid_dpop_proof` | Prova DPoP ausente (cliente público), expirada, reutilizada ou com `htu` divergente |
| `401` | `invalid_client` | `client_id` inexistente ou `client_secret` inválido |
| `403` | `insufficient_scope` | Token válido, mas sem o escopo exigido pela rota |
| `429` | — | Limite de requisições excedido (respeite o cabeçalho `Retry-After`) |
| `502` | — | SIGAA indisponível durante a renovação do token |

### Boas práticas

- Solicite apenas os escopos estritamente necessários para o funcionamento da aplicação (princípio do menor privilégio) — o nível de sensibilidade de cada permissão é exibido ao estudante na tela de consentimento.
- Nunca registre `code`, `access_token`, `refresh_token` ou `client_secret` em logs ou ferramentas de analytics.
- Se uma renovação falhar com `invalid_grant` (ex.: revogação pelo estudante ou troca de senha no SIGAA), limpe os tokens locais e direcione o usuário novamente para `/autorizar`.
- Rotacionar o `client_secret` em `/developers` invalida imediatamente o segredo anterior.

---

## Contato

Dúvidas sobre integração, relato de problemas ou solicitações relacionadas ao OAuth? Entre em contato com a equipe em [developers@followw.app](mailto:developers@followw.app).
