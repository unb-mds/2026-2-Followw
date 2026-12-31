# `sigaa-client`

Biblioteca Python que consulta os portais públicos e autenticados do SIGAA UnB e retorna modelos
Pydantic.

Na retentativa, com `allow_missing_faculty=True`, quando o SIGAA omite a seção de docentes e a contagem de discentes confere,
`list_classroom_members` devolve uma lista `ClassroomMembersWithoutFaculty`.
Quem mantém cache deve preservar os docentes anteriores nesse caso.
Em `list_classroom_posts`, reserve `allow_empty_panel=True` para a retentativa de uma turma com notícia e painel de tópicos vazio.

Em `get_classroom_frequency`, `progress` é `None` quando o SIGAA informa que o andamento está
indisponível. A chamada em `frequency` é lida independentemente do andamento.

## Coletas em lote

Os CSVs de `data/` são gerados por scripts; veja o [guia de coletas](../../docs/coletas-sigaa.md).

O campo `UserProfile.modality` informa `Presencial` ou `A Distância` quando o SIGAA indica a modalidade na linha do curso. Quando o SIGAA omite a modalidade ou o turno, o campo correspondente (`modality` ou `shift`) vale `None`.

Na pós-graduação stricto sensu (mestrado, doutorado ou stricto sensu), se o SIGAA devolver o campo de curso vazio, `course` e `unit` ficam nulos. O nome completo do programa, quando reconhecido no cabeçalho, fica em `program`.

A tela de erro interno do SIGAA ao abrir uma turma gera `ClassroomUnavailable`, subclasse de `SigaaParseError`.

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
| --- | --- | --- |
| `SigaaClient`       | sim   | `.profile`, `.classrooms`, `.documents`, `.enrollments`, `.vacation_enrollments`, `.restaurant`, `.internships`, `.institutional_evaluations` |
| `SigaaPublicClient` | não   | `.classrooms`, `.courses`, `.subjects`, `.curricula`, `.professors`                                  |

O login é feito sob demanda. O token retornado por `authenticate()` pode ser reutilizado com
`SigaaClient(session_token=...)`: sem credenciais, uma sessão expirada levanta `SessionExpired`.
Para reaproveitar conexões TLS entre clients sem misturar cookies, crie um `SigaaPool` e passe
`transport=pool.transport()` (fechando o pool com `async with` ou `await pool.aclose()`).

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
`get_curriculum(course_sigaa_id, sigaa_id)` retorna a matriz, a trilha (`track`, lida do nome da
matriz), vigência (`valid_from`), turno (`D` ou `N`) e componentes: `required_by_period` agrupa
códigos obrigatórios em `required` por `period`; `optional` e `complementary` reúnem os demais
códigos. Optativas encontradas dentro dos períodos também entram em `optional`, sem duplicatas. Os
períodos obrigatórios são positivos.

As cargas horárias são expressas em horas: `total_workload` é o mínimo total; `required_workload` é
a carga obrigatória; os campos `*_min_workload` e `*_max_workload` indicam limites por categoria ou
período. `min_semesters`, `avg_semesters` e `max_semesters` são prazos de conclusão em semestres.
Dados ausentes são `None`; os campos completos estão no [modelo Curriculum](sigaa_client/models.py).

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
ausente representado por `None`. Extrato sem saldo levanta `SigaaParseError`. Avisos de
indisponibilidade do extrato levantam `RestaurantStatementUnavailable`. Se o SIGAA bloquear
o extrato durante o processamento de matrículas, o cliente levanta a subclasse
`RestaurantStatementProcessing`.

As matrículas regular e de férias seguem fluxos diferentes no SIGAA e têm módulos separados.

`client.enrollments.get_enrollment_receipt()` lê o comprovante de solicitação de matrícula regular
(`EnrollmentReceipt`, com número, período, turmas, status e `re_enrollment`).

`client.vacation_enrollments.list_vacation_classrooms()` lê "Ensino > Matrícula On-Line > Realizar
Matrícula em Turma de Férias" e devolve `VacationEnrollmentOffer` com o semestre e todas as turmas
abertas (unidade, IDs do SIGAA, docentes, horário, local, restrição de reserva e flags `requested`,
`can_enroll` e `can_remove`). Chame
`request_vacation_enrollment(classroom_sigaa_id, password, accept_terms=True)` após o aceite do
estudante para a turma e o período escolhidos. O método devolve a mensagem de confirmação.
`remove_vacation_enrollment(classroom_sigaa_id)` remove uma solicitação e devolve a confirmação do
SIGAA. `change_vacation_enrollment(removed, classrooms, password, accept_terms=True)` valida todo o
lote na oferta antes de executar as remoções e solicitações em sequência, informando cada operação
confirmada. Se o SIGAA ignorar uma remoção e só abrir o portal, ela é refeita uma vez em outra
sessão, depois de conferir na oferta que a turma ainda está solicitada.
`get_vacation_enrollment_receipt()` lê o comprovante/atestado de férias (`VacationEnrollmentReceipt`,
com período, código de verificação e turmas).

`enrollments.get_enrollment_receipt_html(registration)` e
`vacation_enrollments.get_vacation_enrollment_receipt_html(registration)` devolvem os mesmos
comprovantes como HTML autocontido e sem scripts, para o navegador imprimir, e levantam
`SigaaParseError` se o documento não trouxer a matrícula informada. Quando o SIGAA recusa a
tela com aviso em `ul.erros` (ex.: fora do período), a abertura levanta `EnrollmentUnavailable`.
Se o SIGAA informar que o discente já cursou uma turma de férias no período, a consulta e o
envio levantam `EnrollmentRejected` com motivo `vacation_already_taken`.
Ausência confirmada de matrícula levanta a subclasse `EnrollmentNotFound`; o bloqueio durante o
processamento das matrículas levanta `EnrollmentProcessing`; turma ausente levanta
`EnrollmentClassroomNotFound`. Recusas na solicitação ou remoção levantam
`EnrollmentRejected`. Veja o [fluxo observado na matrícula de férias](#matrícula-de-férias).

`client.classrooms.list_grades()` lê "Ensino > Consultar Minhas Notas". Cada `ClassroomGrade`
traz `subject_code`, `semester` e a menção (`Grade`) do "Resultado", ou `None` enquanto não houver
nota lançada. Se a mesma disciplina se repete no semestre, resultados iguais aparecem uma vez.
Se divergem, `grade` fica nulo e `conflicting_grades` contém os resultados distintos, pois o
relatório não identifica a turma. Na pós, o semestre é estimado pelo mês de início
(janeiro a junho ou julho a dezembro). Quando o SIGAA bloqueia a consulta durante o processamento
de matrículas, levanta `GradesUnavailable`.

`client.documents.get_student_card_pdf()` retorna os bytes do PDF original da carteirinha estudantil.
`client.restaurant.get_restaurant_credentials()` usa esse mesmo download para extrair o token do QR
code e a validade, sem persistir o arquivo. `client.documents.get_transcript_pdf()` baixa o PDF
original do histórico acadêmico, e `client.documents.get_transcript(registration)` extrai
o currículo e todas as linhas de componentes de "Componentes Curriculares Cursados/Cursando" (com
semestre, número da turma em `classroom_number` quando disponível, situação `TranscriptStatus`
e menção opcional, preservando repetições), levantando
`SigaaParseError` se o histórico for de outra matrícula. A situação `ESP` é preservada como
`TranscriptStatus.ESP`. Quando o PDF omite a vigência após o hífen, `valid_from` é `None`.
Um período incompleto como `2017.` mantém o componente com `semester=None`.

Se a matrícula confere e o parser localiza a falha, `SigaaParseError.pdf_line` indica a primeira
linha do trecho no texto extraído (a partir de 1) e `pdf_excerpt` traz até 240 caracteres.
Quando falta o rótulo do currículo, o parser usa até seis linhas não vazias do cabeçalho
acadêmico reconhecido, compacta os espaços e exclui a coluna de índices acadêmicos.
A API registra `sigaa_pdf_line` e `sigaa_pdf_excerpt` no evento `sigaa.parse_failed`.
O trecho é registrado sem mascaramento e pode conter dados acadêmicos, inclusive menções.

Quando o SIGAA recusa emitir o documento (ex.: perfil sem foto), esses métodos levantam
`DocumentUnavailable` com o motivo informado por ele (`MissingProfilePhoto` quando falta foto).

`await client.documents.get_enrollment_certificate_html(registration)` e
`await client.documents.get_grades_html(registration)` devolvem o atestado de matrícula e o
relatório de notas em HTML autocontido, para imprimir no navegador. Um relatório de outra matrícula
levanta `SigaaParseError`.

### Matrícula de férias

Observações no SIGAA da UnB em 22/12/2026, período 2026.4. Cada operação altera uma turma.
`can_enroll` exige seta verde, ausência de restrição e de solicitação anterior. Na linha amarela,
`requested=True` impede um novo pedido mesmo quando a seta aparece. A retirada depende de
`can_remove`. Choque de horários e pré-requisitos ainda podem impedir o pedido.

Use `EnrollmentRejected.reason` (`EnrollmentRejectionReason`) para tratar as recusas.
`original_message` guarda o texto do SIGAA quando disponível, inclusive se o motivo for
`unknown`. Recusas locais podem vir sem mensagem original.

| Etapa | Condição | Resposta observada |
| --- | --- | --- |
| Lista | Reserva de vagas, sem seta verde | Essa turma está reservada para matrizes curriculares específicas |
| Seleção | Seta verde em linha amarela já solicitada | Você já solicitou matrícula nesta turma de férias. |
| Seleção | Choque de horários | Ocorreram choque de horários com as solicitações de turmas realizada pelo discente [discente]: [disciplina, turma e horário] e [disciplina, turma e horário] |
| Confirmação | Termo em “Não”, valor inicial | Para efetuar a matrícula, é necessário aceitar os Termos de Matrícula em Turmas de Férias. |
| Confirmação | Senha incorreta no formulário que só pede senha | Dados Incorretos, a operação não foi realizada. |
| Confirmação | Falta de pré-requisito | O Discente [discente] não pode cursar ou integralizar o componente [código e nome], pois não possui os pré-requisitos necessários. |
| Confirmação | Solicitação registrada | Operação realizada com sucesso! |
| Remoção | Diálogo do navegador | Confirma a remoção desta informação? |
| Remoção | Solicitação retirada | Solicitação de Matrícula removido(a) com sucesso. |

A reserva está na própria linha. Duplicidade e choque voltam à lista antes do termo. As demais
recusas aparecem em `ul.erros` na confirmação. O texto de choque e de pré-requisito contém nome
e matrícula. Evite repassá-lo integralmente a logs ou à API. A mensagem de dados incorretos é
genérica e não permite identificar qual campo falhou.

Na mesma turma, o SIGAA mostrou senha e CPF (`inputHiddenOpcaoExibir=3`) e, em outra abertura,
só senha (`2`). Como na edição de perfil, o cliente sempre envia a opção `2` e confirma só com a
senha. O argumento obrigatório `accept_terms=False` resulta em
`terms_not_accepted` antes de acessar o SIGAA.

O sucesso em `ul.info` confirma o pedido. O atestado pode mostrar `EM ESPERA` enquanto a vaga
está pendente. A remoção observada vale para uma solicitação pendente e usa um único postback
sem senha. O cliente envia essa ação diretamente, então a interface deve pedir a confirmação.
O cliente não repete escritas. Se a resposta se perder ou faltar a mensagem esperada, releia a
lista antes de tentar novamente.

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
direto. Imagens que apontam para a raiz do AVA ficam no texto do tópico em Markdown,
exceto quando fazem parte da descrição de um material. Vídeos incorporados usam o título
do item e o endereço do `iframe`. Um vídeo de apoio com título dentro da descrição
preserva o arquivo ou a tarefa original. A leitura não registra visualização.
Arquivos que exigem postback não recebem URLs fictícias, e seus bytes não são armazenados.
`material_kind` (`MaterialKind`) diz o que o material é: `file` (baixável pelo download abaixo),
`link` (em `url`) ou `action` (ação do SIGAA, como enviar tarefa, só disponível lá; tarefas com
período na descrição também expõem `starts_on` e `ends_on`). Avaliações preservam data e horário
(`starts_at` quando preciso, `time_label` para textos como “Hora da aula”), sem notas individuais
nem datas de publicação inventadas. O vínculo da avaliação ao tópico só existe se informado pela
origem.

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
notícias das "Últimas Atualizações" e as avaliações e tarefas de "Minhas atividades". O detalhe
fica nos posts da turma (`classroom_sigaa_id`). Tarefas com ID no link trazem `sigaa_id`.
Atividades de disciplinas sem vínculo inequívoco com uma turma vêm sem turma.

### Editar perfil

`UserProfile.status` traz a situação do discente: `active`, `canceled`, `finished` ou, fora
desses, o nome que o SIGAA mostrar. Só alunos ativos conseguem pedir matrícula de férias.

`client.profile.get_profile()` levanta `ProfileUnavailable` quando o SIGAA exibe a página de
erro interno "Comportamento Inesperado!" no lugar do perfil.

`client.profile.update_profile(password=..., bio=..., photo=bytes_jpeg)` atualiza a conta
autenticada. Omita `bio` para preservá-la ou passe `""` para limpá-la. Para remover a foto, use
`remove_photo=True` sem enviar os outros campos. O chamador valida o JPEG antes do envio. O client
relê o formulário para confirmar a gravação e não repete o POST em caso de falha.

`photo_absence_confirmed` indica que o SIGAA exibiu o avatar padrão. Se a imagem estiver ausente no
HTML, o valor fica `False` e uma foto já conhecida pode ser preservada.

Se o formulário confirmar a edição e a leitura posterior do painel falhar,
`ProfileReadFailedAfterEdit` carrega a foto e a bio confirmadas.
