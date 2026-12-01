# `sigaa-client`

Biblioteca Python que consulta os portais públicos e autenticados do SIGAA UnB e retorna modelos
Pydantic.

## Exemplo de uso

```python
from pydantic import SecretStr
from sigaa_client import Credentials, SigaaClient, SigaaPublicClient

credentials = Credentials(registration="251000000", password=SecretStr("..."))

async with SigaaClient(credentials) as client:
    profile = await client.profile.get_profile()
    classrooms = await client.classrooms.list_classrooms()
    evaluations = await client.institutional_evaluations.list_evaluations()

async with SigaaPublicClient() as client:
    turmas = await client.classrooms.search("gama")
    componentes = await client.subjects.search("gama", code="FGA00")
    docentes = await client.professors.search("gama")
```

| Client              | Login | Módulos                                                                                              |
| ------------------- | ----- | ---------------------------------------------------------------------------------------------------- |
| `SigaaClient`       | sim   | `.profile`, `.classrooms`, `.documents`, `.restaurant`, `.internships`, `.institutional_evaluations` |
| `SigaaPublicClient` | não   | `.classrooms`, `.subjects`, `.curricula`, `.professors`                                              |

O login é feito sob demanda. O token retornado por `authenticate()` pode ser reutilizado com
`SigaaClient(session_token=...)`: sem credenciais, uma sessão expirada levanta `SessionExpired`.

Todos os erros derivam de `SigaaError`.

`client.institutional_evaluations.list_evaluations()` lê as avaliações disponíveis no Portal
Discente. Cada `InstitutionalEvaluation` inclui o ID do SIGAA, semestre, título do formulário,
perfil entrevistado, modalidade a distância, as datas do período de resposta e `answered`. O SIGAA
mantém a avaliação respondida na lista e só avisa ao abri-la ("já realizada"), então a lista abre
cada avaliação para preencher `answered`; `get_questionnaire` levanta
`InstitutionalEvaluationAlreadyAnswered` nesse caso. `get_questionnaire(evaluation.sigaa_id)` abre o
questionário de avaliação da docência e retorna instruções em Markdown, perguntas de cada turma e
docente com as opções de resposta e os campos de comentário, incluindo as respostas do rascunho
atual.

`list_previous_evaluations()` lista as avaliações já encerradas que o SIGAA permite rever, sem
`respondent_profile` (`None`). `get_previous_questionnaire(sigaa_id)` abre uma delas somente para
leitura e retorna o mesmo `InstitutionalQuestionnaire`, com as notas e comentários enviados. As
avaliações anteriores não podem ser alteradas.

`save_draft(sigaa_id, answers)` grava as alterações e devolve o rascunho reaberto.
`submit_evaluation(sigaa_id, answers=None)` finaliza o rascunho atual, aplicando as alterações
informadas, e devolve a mensagem de confirmação do SIGAA. As duas operações preservam os campos
omitidos de `answers`. Use a chave `question.field` e um `choice.value` para notas, `comment.field`
para o texto e `comment.instructor_field` com um valor de `comment.instructor_choices` para escolher
um docente; a opção `Todos` (valor `-1`, que o SIGAA também usa para "Nenhum") vale para a turma
inteira. Passe `None` como valor para limpar uma nota ou um comentário.

```python
resource = client.institutional_evaluations
questionnaire = await resource.get_questionnaire(evaluation.sigaa_id)
question = questionnaire.targets[0].questions[0]
draft = await resource.save_draft(evaluation.sigaa_id, {question.field: "10"})
# Após revisar e responder às demais perguntas:
confirmation = await resource.submit_evaluation(draft.evaluation.sigaa_id)
```

Valores inválidos levantam `ValueError` antes de gravar. Uma recusa do SIGAA levanta
`InstitutionalEvaluationRejected` com o motivo. Quando o resultado da gravação fica incerto,
`InstitutionalEvaluationWriteUnconfirmed` indica que é preciso consultar o SIGAA antes de tentar
gravar novamente.

`client.internships.list_internships()` lista as ofertas do mural, incluindo resumos repetidos. Use
`only_my_course=True` para ver só as do seu curso e `get_internship(vaga.reference)` para abrir o
detalhe, com descrição em Markdown. O SIGAA não expõe um ID estável e `sigaa_id` fica `None`. A
referência depende da posição e do texto da tabela. Se o texto mudar, o detalhe levanta
`InternshipNotFound`. Ofertas com o mesmo resumo são abertas pela posição da linha, então uma troca
entre linhas idênticas pode passar despercebida.

Valores monetários usam `Decimal` e datas seguem o calendário da UnB, sem fuso no valor retornado.
Transporte zero, bolsa ou descrição em branco e anexo ausente ficam `None`. O link do anexo pode
exigir sessão SIGAA.

`client.curricula.list_curricula(course_sigaa_id)` lista as estruturas de um curso.
`get_curriculum(course_sigaa_id, sigaa_id)` retorna a matriz, vigência (`valid_from`), turno (`D` ou
`N`) e componentes: `required_by_period` agrupa códigos obrigatórios em `required` por `period`;
`optional` e `complementary` reúnem os demais códigos. Optativas encontradas dentro dos períodos
também entram em `optional`, sem duplicatas. Os períodos obrigatórios são positivos.

As cargas horárias são expressas em horas: `total_workload` é o mínimo total; `required_workload` é
a carga obrigatória; os campos `*_min_workload` e `*_max_workload` indicam limites por categoria ou
período. `min_semesters`, `avg_semesters` e `max_semesters` são prazos de conclusão em semestres.
Dados ausentes são `None`; os campos completos estão no [modelo Curriculum](sigaa_client/models.py).

```sh
uv run python packages/sigaa-client/scripts/collect_curricula.py --year 2026
uv run python packages/sigaa-client/scripts/collect_curricula.py --latest-only
```

A coleta lê `data/courses.csv` e gera `data/curricula.csv` e `data/curriculum_components.csv`. O
primeiro contém metadados; o segundo tem uma linha por período da matriz, com códigos separados por
espaço em `subject_codes`. `kind` distingue obrigatórias (`required`, período positivo), optativas
(`optional`, período `0`) e complementares (`complementary`, período vazio). Os CSVs se relacionam
pelo curso e ID da matriz no SIGAA; períodos sem matérias têm `subject_codes` vazio.

A seleção inclui matrizes ativas criadas no ano de referência e nos três anteriores, mais a última
anterior por turno. Sem revisões recentes, mantém a mais recente; empates são preservados. Quando só
há matrizes futuras ativas, mantém as mais recentes, sem antecipar sua vigência. Cursos sem matrizes
ativas não entram na coleta. O ano de criação seleciona o conjunto coletado; consultas por ingresso
devem respeitar o semestre de vigência em `valid_from`.

`--latest-only` mantém apenas o ano mais recente por turno; `--course ID` faz coleta parcial e exige
`--output-dir` diferente de `data/`, para não substituir o dataset completo. Os CSVs só são
substituídos após concluir a coleta de todos os cursos selecionados.

O `uv run db-init` da API valida e importa os CSVs após o seed de cursos, atualizando matrizes e
substituindo seus componentes na mesma transação. Matrizes ausentes da coleta ficam inativas,
preservando componentes e vínculos de usuários. Os códigos podem incluir matérias históricas que não
estão em `subjects`.

`client.subjects.search(unit=None, level=TeachingLevel.GRADUACAO, type=None, code=None, name=None)`
consulta o catálogo público com filtros combináveis. `unit` aceita `Unit`, ID ou trecho não ambíguo
do nome; `code` e `name` aceitam trechos. `level` usa `SubjectLevel` (F, G, L, R ou S); `type` usa
`SubjectType` (DISCIPLINA, ATIVIDADE, BLOCO ou MÓDULO). Identifique componentes por `sigaa_id`, pois
códigos podem se repetir entre níveis.

O retorno `SubjectSearchResult` contém `items`, `returned_count`, `messages` e `truncated`. Se o
SIGAA sinalizar o limite de 2000 resultados, preserva a lista parcial e marca `truncated=True`;
refine os filtros para obter resultados completos. Busca vazia retorna `items=()` e a mensagem da
origem; filtros recusados levantam `SigaaSearchError`.

`client.subjects.get_details(subject)` abre o resumo de um `PublicSubject` da busca e devolve um
`SubjectDetails`: nome, carga horária total (a da busca, quando o resumo traz 0h), unidade
responsável (o nome, como em `units.csv`, sem o código hierárquico) e `prerequisites`,
`corequisites` e `equivalences` (só a expressão ativa), como o SIGAA as escreve, ou `None` quando
não há. A busca pública não lista componentes inativos; eles só abrem pelo link da matriz, com
`client.curricula.get_subject_details(course_sigaa_id, curriculum_sigaa_id, code)`, que devolve o
mesmo modelo (com a carga do rótulo da matriz como reserva). Os dois servem mesmo sem oferta no
semestre.

`client.restaurant.get_restaurant_statement()` retorna saldo, extrato e grupo (1 a 4), com grupo
ausente representado por `None`. Extrato sem saldo levanta `SigaaParseError`.

`client.classrooms.list_grades()` retorna todas as menções de "Ensino > Consultar Minhas Notas" num
único relatório. Cada `ClassroomGrade` traz `subject_code`, `semester` e a menção (`Grade`) do
"Resultado", ou `None` enquanto não houver nota lançada. `client.documents.get_student_card_pdf()`
retorna os bytes do PDF original da carteirinha estudantil.
`client.restaurant.get_restaurant_credentials()` usa esse mesmo download para extrair o token do QR
code e a validade, sem persistir o arquivo. `client.documents.get_transcript_pdf()` baixa o PDF
original do histórico acadêmico, e `client.documents.get_completed_subjects(registration)` extrai
dele os códigos com situação CUMP e levanta `SigaaParseError` se o histórico for de outra matrícula.
Quando o SIGAA recusa emitir o documento (ex.: perfil sem foto), esses métodos levantam
`DocumentUnavailable` com o motivo informado por ele (`MissingProfilePhoto` quando falta foto).

`collect_subjects.py` monta `data/subjects.csv` com os componentes citados nos outros CSVs de
`data/` (turmas, matrizes, docentes e requisitos). Cada código vem do catálogo público ou, se
inativo, da primeira matriz com detalhes legíveis; os requisitos dos acrescentados são seguidos até
não aparecer código novo. `unit_id` é a unidade responsável, achada pelo nome em `units.csv`. Por
padrão, as linhas já gravadas são mantidas e a coleta busca as referências pendentes dos outros CSVs
e dos requisitos já registrados. `--refresh` coleta tudo de novo, segue os requisitos de todos e
mantém a linha antiga de quem o SIGAA não devolver. Se o resumo não trouxer uma unidade reconhecida,
a unidade já registrada é mantida. A falha de um componente não derruba a coleta: ele fica de fora
(ou com a linha antiga) e é listado no fim. Como a coleta lê os outros CSVs, rode antes
`collect_classrooms.py`, `collect_curricula.py` e `collect_professors.py`. Da raiz do monorepo:
`uv run python packages/sigaa-client/scripts/collect_subjects.py`. Depois execute `uv run db-init`
em `apps/api/` para carregar o catálogo no banco local.

### Plano de ensino

`await client.classrooms.get_classroom_teaching_plan(classroom_id)` retorna `ClassroomTeachingPlan`
ou `None` quando o SIGAA informa que a turma não possui plano. Metodologia, procedimentos de
avaliação e atendimento vêm em Markdown; cronograma, avaliações e referências preservam a ordem e as
repetições da tela. Datas usam `date`, textos vazios são `None` e coleções vazias são tuplas. O
relatório do programa do componente é outra tela e não faz parte desse resultado.

### Posts da turma

`await client.classrooms.list_classroom_posts(classroom_id)` reúne notícias, tópicos de aula,
materiais dos tópicos e a agenda de avaliações em `ClassroomPost`. `type` usa `PostType`: `news`,
`topic`, `material` ou `assessment`. `id` é uma chave opaca por turma, com prefixo da categoria;
`topic_id` vincula cada material ao tópico. A lista principal é aberta em modo lista, mesmo se a
sessão estiver paginada.

Tópicos expõem `starts_on`, `ends_on` e texto em Markdown. Como a lista do SIGAA não expõe seus IDs,
a chave do tópico deriva do título e período; editar esses campos produz outra chave. Materiais
preservam o identificador de origem em `sigaa_id`; `url` só é preenchida quando há um link HTTP
direto. Arquivos que exigem postback não recebem URLs fictícias, e seus bytes não são armazenados.
`material_kind` (`MaterialKind`) diz o que o material é: `file` (baixável pelo download abaixo),
`link` (em `url`) ou `action` (ação do SIGAA, como enviar tarefa, só disponível lá). Avaliações
preservam data e horário (`starts_at` quando preciso, `time_label` para textos como “Hora da aula”),
sem notas individuais nem datas de publicação inventadas. O vínculo da avaliação ao tópico só existe
se informado pela origem.

Notícias da lista trazem título e dia; use `get_classroom_news` com o `sigaa_id` para texto e
anexos.

`async with client.classrooms.download_classroom_material(classroom_id, material.id) as file` abre
um material `file` dos tópicos da Principal. `file.content` entrega os bytes em blocos dentro desse
contexto. O nome e o tipo estão em `file.filename` e `file.content_type`. O ID opaco da postagem
identifica o arquivo dentro do tópico, inclusive com nomes repetidos. A turma e o formulário são
reabertos a cada download e após renovação de sessão. Ausência do arquivo levanta
`MaterialNotFound`; página de erro ou destino não autorizado, `SigaaParseError`. Links externos
continuam em `url`; a tela Materiais → Arquivos e o ZIP não são consultados.

`await client.classrooms.list_dashboard_posts()` lê a home do SIGAA e devolve `DashboardPost`: as
notícias das "Últimas Atualizações" e as avaliações de "Minhas atividades". A home não traz IDs,
então o detalhe fica nos posts da turma (`classroom_sigaa_id`); avaliação de disciplina que não casa
com uma única turma do portal vem sem turma.

### Editar perfil

`client.profile.update_profile(password=..., bio=..., photo=bytes_jpeg)` atualiza a conta
autenticada. Omita `bio` para preservá-la ou passe `""` para limpá-la. Para remover a foto, use
`remove_photo=True` sem enviar os outros campos. O chamador valida o JPEG antes do envio. O client
relê o formulário para confirmar a gravação e não repete o POST em caso de falha.

`photo_absence_confirmed` indica que o SIGAA exibiu o avatar padrão. Se a imagem estiver ausente no
HTML, o valor fica `False` e uma foto já conhecida pode ser preservada.

Se o formulário confirmar a edição e a leitura posterior do painel falhar,
`ProfileReadFailedAfterEdit` carrega a foto e a bio confirmadas.
