# Cache, TTL e sincronização da API

Resumo das regras que decidem **quando a API serve o cache, quando vai ao SIGAA e quando não
sincroniza**. O código vive em `apps/api/api/sync/` (motor), `cache.py` (`Cache-Control`) e nas
`service.py` de cada feature, onde ficam os TTLs.

## Visão geral

1. A rota chama um service, que lê o cache do banco (Postgres) com `Sync.resolve`.
2. **Cache dentro do TTL**: responde na hora, sem tocar no SIGAA.
3. **Cache vencido**: responde na hora com o que tem e agenda um **job** para atualizar
   (_stale-while-revalidate_).
4. **Sem cache** (ou o cliente exigiu revalidar): busca no SIGAA **antes de responder**, com a
   sessão do próprio usuário.

Os jobs rodam no próprio processo da API, **depois** que a resposta sai (`BackgroundTasks`), o que
funciona igual num servidor comum e em ambiente serverless. Cada job loga numa **sessão própria** do
SIGAA com a credencial em memória, roda as tarefas e faz logout. A sessão do usuário nunca é usada
num job.

## TTLs

O TTL conta a partir do `synced_at` do dado e vence quando `idade > TTL` (estritamente maior). Sem
TTL (`None`), o dado **nunca vence** sozinho.

| Dado                            | TTL                                       | Quem tem o `synced_at`  | Observação                                         |
| :--- | :--- | :--- | :--- |
| Perfil (`/me`)                  | 12 h                                      | usuário                 |                                                    |
| Histórico acadêmico            | 7 dias                                    | vínculo acadêmico       | Matriz oficial, aproveitamentos e dispensas         |
| Lista de turmas (`/classrooms`) | 72 h                                      | usuário                 | Vale para todos os semestres                       |
| Participantes da turma          | 48 h (6 h durante o período de matrícula) | turma                   | semestre passado: sem TTL                          |
| Estatísticas da turma           | sem TTL                                   | turma                   | Revalidada com `no-cache`                          |
| Plano de ensino                 | sem TTL                                   | turma                   | Revalidável pelo cliente; ausência também é salva  |
| Menções do relatório            | 24 h                                      | usuário                 | Sync da conta; não congela após consolidação       |
| Frequência da turma             | 24 h                                      | vínculo usuário × turma | Turma de semestre passado: sem TTL                 |
| Lista de posts da turma         | 24 h                                      | turma                   | Turma de semestre passado: sem TTL                 |
| Verificação da home do SIGAA    | 1 h                                       | usuário                 | Agenda sync das turmas com novidades não salvas    |
| Conteúdo de uma notícia         | sem TTL                                   | notícia                 | Gravado no primeiro acesso; só muda com `no-cache` |
| Cardápio do RU                  | 5 dias                                    | campus                  | Sem job: revalida na hora (veja abaixo)            |

"Turma atual" é a que o SIGAA marca como do semestre vigente (`ClassroomParticipant.current`).

Dados **por turma** (participantes, estatísticas, notícias) são compartilhados entre os usuários: se
outro aluno da mesma turma sincronizou há pouco, o seu cache também está fresco. A frequência é por
usuário.

## `Cache-Control` do cliente

O cliente só consegue ser **mais exigente** que o servidor, nunca menos: os TTLs acima continuam
valendo.

| Diretiva                  | Efeito                                                                                                                    |
| :--- | :--- |
| _(nenhuma)_               | Segue só os TTLs do servidor                                                                                              |
| `no-cache` ou `max-age=0` | Busca no SIGAA antes de responder                                                                                         |
| `max-age=N`               | Busca antes de responder se o cache tem N s ou mais. Um `N` maior que o TTL **não** impede a revalidação em segundo plano |
| `stale-if-error[=N]`      | Se o SIGAA falhar, serve o cache (de até N s; sem valor, de qualquer idade)                                               |
| `only-if-cached`          | Nunca busca na hora. Sem cache → `504`. Com cache vencido, serve e **ainda agenda** o job                                 |

Respostas com cache saem com `Cache-Control: private, no-cache` e `Age`. Rotas sem cache saem com
`no-store`.

## Histórico acadêmico

O login agenda `sync_transcript` após a sincronização da conta de graduação. O perfil pode
responder antes do PDF, com `transcript_synced_at` nulo. A consulta a `/me/subjects` aguarda a
primeira leitura. Com `only-if-cached`, ela retorna 504 se faltar histórico e o perfil pode
ser servido sem ele. A revalidação manual do perfil web também atualiza o histórico.
Falhas de leitura preservam a matriz, os componentes e a data da última gravação válida.

Se o relatório de notas da graduação traz menções diferentes para o mesmo código e semestre,
`sync_grades` consulta o histórico e reaproveita a leitura na mesma requisição ou job.
Só atribui a menção consolidada que corresponde à turma e consta entre os resultados do relatório.
Sem confirmação, preserva o valor anterior e sincroniza as demais disciplinas.

Apenas componentes `CUMP` e `DISP` são salvos em `user_completed_subjects`. `sync_transcript` e
`resolve_transcript` aceitam `sync_grades=True` (padrão `False`) como fallback interno para
preencher somente menções ausentes em vínculos de aluno já existentes, sem sobrescrever o que
`list_grades` gravou nem atualizar `grades_synced_at`.

## Quando a API sincroniza

### Na requisição (antes de responder)

- **Não há cache** do dado.
- O cliente pediu (`no-cache`, `max-age` vencido). Aqui a lista de turmas também regrava as turmas
  de semestres passados (`refresh`).
- Uma turma que **não está no cache** do usuário é pedida: a lista de turmas é relida na hora. Se
  mesmo assim a turma não aparece → `404`.
- Cardápio do RU vencido (ou intervalo pedido sem nenhum dia em cache).

Se a busca falhar e houver cache aceito pelo `stale-if-error`, ele é servido. Senão o erro sobe
(`502` para falha da origem).

### Em segundo plano (job depois da resposta)

- O dado foi servido **vencido** (idade > TTL): agenda a tarefa daquela turma, ou da conta.
- A lista de turmas está vencida ao abrir qualquer turma: agenda o sync da conta.
- **Login** (`POST /auth/sigaa`) e **refresh** (`POST /auth/sigaa/refresh`, chamado ao abrir o app):
  se perfil, histórico, lista de turmas, menções ou detalhes elegíveis estão vencidos, agenda o sync da conta.
  O job atualiza perfil, lista de turmas e menções vencidos e agenda **um job por turma** com as
  tarefas pendentes: participantes, estatísticas de turmas passadas e plano de ensino de turmas
  atuais. A renovação OAuth (`POST /oauth/token`) também agenda esse sync.

O login pré-aquece perfil, histórico, turmas, menções, participantes, estatísticas históricas e planos de
ensino atuais. Frequência e posts são sincronizados nas consultas que os utilizam, inclusive a
agenda semanal e a verificação de novidades da home.

O Wrapped é a exceção: login e refresh agendam `sync_wrapped` nas turmas do ano sem participantes
ou frequência no cache. É um passo só por turma, para a chave do job não mudar enquanto o cache
enche. `GET /me/wrapped` lê o cache de todas as turmas de uma vez (`Sync.resolve_many`) e só vai ao
SIGAA pelas que faltam. O front pede `/me/wrapped` com `only-if-cached` junto com
`GET /me/wrapped/progress`: com tudo em cache, abre na hora; com um 504, consulta o progresso a cada
segundo e pede de novo quando todas as turmas e as menções estão prontas. A retrospectiva fica só na memória da aba (`staleTime: Infinity`, fora do
IndexedDB), pré-carregada pelo layout do app para quem está logado.

Um job por turma leva todas as tarefas vencidas dela; tarefas repetidas na mesma requisição entram
uma vez. A tarefa de histórico confere novamente o TTL antes de baixar o PDF.

## Quando a API **não** sincroniza

- **Cache dentro do TTL** e o cliente não pediu para revalidar.
- **Dado sem TTL**: estatísticas, plano de ensino e conteúdo de notícia, além de participantes,
  frequência e lista de posts de turmas de semestres passados. Não vencem por tempo, mas aceitam
  revalidação por `no-cache` ou `max-age`, respeitando o congelamento dos participantes. Detalhes
  imutáveis de posts exigem especificamente `no-cache`.
- **Regras do calendário acadêmico** (`api/academic_calendar.py`): passados 3 dias do fim do
  semestre da turma, os participantes vencem até um último sync. Depois dele, **nunca** são
  ressincronizados, nem com `no-cache` nem no login. Semestres anteriores ao calendário já contam
  como encerrados.
- **Turmas passadas na lista**: o job de fundo não regrava turmas de semestres passados que já
  existem (só um `refresh` do cliente faz isso).
- **`only-if-cached`**: nunca vai ao SIGAA na requisição (`504` sem cache).
- **Outro usuário sincronizou** a mesma turma há pouco: o `synced_at` compartilhado ainda está
  fresco.
- **Job duplicado**: com Redis configurado, o mesmo job (mesma matrícula, turma e tarefas) só roda
  uma vez a cada **30 s**. Pedidos seguidos de um dado vencido não geram uma fila de jobs. Sem
  Redis (ou com ele fora do ar), todo job roda.
- **Job perdido**: o job só existe na memória do processo. Se a instância cair ou for substituída
  por um deploy no meio dele, o dado segue vencido até o próximo acesso agendar de novo.
- **Senha recusada no job**: o job é descartado em silêncio (sem retentativa). Na requisição vira
  `401` e apaga os cookies.
- **Turma saiu da lista do usuário** depois de agendada: o job é descartado.
- **Turma ou notícia sumiu do SIGAA** (`ClassroomNotFound`, `NewsNotFound`) ou **gravação
  concorrente** (`IntegrityError`): a tarefa é descartada, sem retentativa.
- **Recursos sem cache de conteúdo**: extrato/token do RU, PDFs, arquivos de materiais, estágios e
  `/public/classrooms` consultam a origem. Configurações usam o banco. A edição de perfil grava no
  SIGAA e atualiza o cache do perfil, mas sua resposta usa `no-store`.

## Falhas e retentativas

| Situação                                              | Resultado                                                        |
| :--- | :--- |
| Origem falha (SIGAA/HTTP) no job                      | **1 retentativa**, após 30 s, só com as tarefas que falharam     |
| Falha no login do job                                 | Retenta o job inteiro uma vez                                    |
| Falha de novo na retentativa                          | Desiste; o cache segue vencido até o próximo acesso              |
| Requisição: origem falha, sem `stale-if-error`        | Erro `502` (o cache não é usado)                                 |
| Requisição: origem falha, com `stale-if-error` válido | Serve o cache                                                    |
| Gravação concorrente na requisição                    | Tenta gravar até 3 vezes; depois serve o que o outro sync gravou |
| Cache continua vazio após sincronizar                 | `503` ("Cache is being updated, try again")                      |

Os jobs de um mesmo usuário (entre requisições no mesmo processo e os que eles geram) rodam no
máximo **4 em paralelo**, para poupar o CAS. Os gerados por um job (um por turma, após o da conta) e
a retentativa, 30 s depois, rodam no mesmo processo: na Vercel, todos cabem na duração máxima da
função que respondeu.

## Cardápio do RU (sem job)

Não passa pelo `Sync`: o cardápio é público e vem do site da UnB, sem login.

- Cache por campus, TTL de 5 dias. Vencido, o cardápio **inteiro** do campus é baixado e gravado na
  hora.
- Todos os dias do período informado no link são salvos; dias sem refeições têm os campos `null`.
- Intervalo pedido sem nenhum dia em cache vai ao site mesmo com o campus fresco.
- Site fora do ar: se houver cache do intervalo, serve-o (TTL vencido) ou só com `stale-if-error`
  (se o cliente forçou a revalidação). Sem cache do intervalo → `502`.
- Erro ao ler ou gravar o cache no banco só é logado: a resposta sai do site.

## Cache no navegador

O front tem outra camada, independente: o TanStack Query persiste os dados da API por 14 dias para o
modo offline. Veja [offline.md](offline.md).

## Exportação dos dados pessoais

`GET /me/data` aceita só a sessão dos cookies (rejeita OAuth com `401`), responde com
`Cache-Control: no-store` e aplica cotas próprias por IP e matrícula. A rota lê exclusivamente o
Postgres, sem chamar o SIGAA, reunindo perfil, curso, matriz, preferências, timestamps de sync,
turmas com menções e frequências, histórico, emblemas, autorizações e aplicativos OAuth criados pelo
usuário e a data da última exclusão — omitindo identificadores internos (`front_end_id`) e segredos
criptográficos (`secret_hash`, `secret_salt`, `salt`, `key_thumbprint`).

No front, a seção **Seus dados** em `/configuracoes` consulta `GET /me/data`, anexa o bloco `device`
com tema, grade, simulações, turmas recentes e notícias vistas do `localStorage`. Do cache offline da
conta, inclui o extrato do RU e a lista de avaliações institucionais quando disponíveis. A exportação
não consulta o SIGAA, não inclui a carteirinha ou respostas de avaliações e não persiste o JSON no
cache de consultas. As autorizações incluem o último acesso, mesmo para as já expiradas.

## Exclusão dos dados pessoais

`DELETE /me/data` aceita só a sessão dos cookies e conta nas cotas de login (do IP e da matrícula).
Confere a senha num login próprio no SIGAA e, numa única transação, limpa os dados acadêmicos e
preferências, preserva o cadastro compartilhado e revoga autorizações OAuth, inclusive os
aplicativos criados pelo usuário. A trava da conta é `FOR NO KEY UPDATE`, que não barra as FKs
gravadas pelo sync dos colegas. `user_data_deletions` guarda a data, o motivo e o comentário da última
exclusão vinculados à conta. Respostas omitidas ficam nulas. O cookie guarda o início da sessão.

A exclusão não encerra sessões de outros dispositivos nem descarta jobs em andamento. Depois do
sucesso, a API encerra a sessão deste dispositivo no SIGAA e o front limpa os dados locais, avisando
as outras abas pelo `BroadcastChannel`. A página `/excluir-conta` lê nome e matrícula do `/me`, sem
renovar a sessão nem preparar o modo offline.

## Posts das turmas

`ClassroomPosts` (`classroom_posts`) reúne notícias, tópicos de aula, materiais e agenda de
avaliações. `source_id` identifica o post dentro da turma, `type` indica `news`, `topic`, `material`
ou `assessment`, e a chave estrangeira composta de `topic_id` impede vincular um material a um
tópico de outra turma.

`GET /classrooms/{classroom_id}/posts` aceita `?type=material` (ou outra categoria).
`GET /classrooms/{classroom_id}/posts/{post_id}` usa o `id` opaco da listagem.

`GET /posts` devolve diretamente do banco até cinco notícias e todas as próximas avaliações
(`starts_on` de hoje em diante) das turmas do usuário, nessa ordem, com IDs e conteúdo já salvo. A
identidade é `(classroom_id, source_id)`, nunca título e data. A cada hora, quando há turmas atuais,
agenda uma verificação da home do SIGAA. O job relê as listas das turmas com notícias, avaliações
ou tarefas ainda não presentes no cache. O conteúdo das notícias continua sob demanda; `updating`
indica que a verificação está pendente e precisa ser agendada.

`GET /posts/calendar` reúne do cache apenas os campos de calendário das avaliações e tarefas com
data das turmas pedidas (até 50 IDs por consulta), com resposta `no-store`. Turmas já sincronizadas
e sem eventos aparecem com lista vazia; quando há turmas atuais com a home vencida, um único job
(`sync_calendar_posts`) lê a home e atualiza, na mesma sessão, as turmas com novidade e as demais
atuais vencidas (`updating: true`). O polling comum respeita a deduplicação de 30 s no Redis;
`retry=true` força nova tentativa apenas para os jobs ainda pendentes e não em andamento. Com OAuth,
turmas de semestres anteriores exigem `classrooms.history:read`.

`sync_posts` atualiza a lista completa quando necessário; seu TTL é de 24 horas nas turmas atuais e
listas históricas não vencem. A verificação da home também pode antecipar o sync. Tópicos, materiais
e avaliações atualizam seus conteúdos junto com a lista. Notícias mantêm o carregamento de conteúdo
sob demanda por `sync_news_content`, com revalidação por `Cache-Control: no-cache`. Posts removidos
da origem são preservados, assim como os conteúdos de notícias já consultados. Datas de publicação
ausentes continuam nulas; a agenda usa campos próprios para data e horário. Resultados individuais
ficam fora dos posts.

O banco não tem migrações de esquema: mudanças de colunas exigem recriá-lo; `db-init` só cria
tabelas ausentes e semeia os dados de referência.

`POST /classrooms/{classroom_id}/posts/{post_id}/download` baixa um material diretamente do SIGAA,
sem guardar seus bytes. Plano de ensino fica em `GET /classrooms/{classroom_id}/teaching-plan` e
retorna `null` se a origem não disponibiliza plano; essa ausência também fica em cache.

## OAuth e validade imutável

Chamadas OAuth validam a autorização e os escopos antes de servir o cache e seguem as mesmas regras
de sincronização da web. Permissões também limitam os campos retornados e o acesso a semestres
passados. Conteúdos tratados como imutáveis pelo motor só são revalidados com `no-cache`; `max-age`
não os força. Isso difere de `FROZEN`, que impede até a revalidação com `no-cache`.
