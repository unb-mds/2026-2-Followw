# Logs da API

A API emite um JSON por linha em stderr, pelo logger `followw`. Cada requisição recebe um
`request_id` gerado internamente, compartilhado por seus eventos no logger `followw`.

- `request.started`: método; `request.completed`: rota parametrizada, status e duração.
- `request.failed`: falha não tratada durante a requisição.
- `sigaa.connect.*` / `sigaa.logout.*`: abertura e encerramento da sessão do SIGAA.
- `queue.publish.*`: publicação e quantidade de jobs.
- `job.*`: tentativa, quantidade de etapas e resultado da execução.
- `sync.task.*`: início, fim ou falha de cada tarefa, incluindo as subtarefas da conta.

Eventos de conclusão e falha de operações incluem `duration_ms`, o tempo decorrido (inclui espera de
rede e banco; não é uma medição de CPU). Falhas incluem `error_type` e, quando há traceback,
`error_file`, `error_function` e `error_line` do último frame, sem mensagem, variáveis locais ou
traceback completo. Um job pode terminar normalmente com etapas que falharam:
`job.result.failed_count` informa isso, e
`sync.task.retry_pending` identifica a etapa. Cada entrega de job tem seu próprio `request_id`.

O módulo `api/logger.py` aceita apenas metadados operacionais definidos em sua lista de campos. Não
passe valores sensíveis nos campos permitidos: os nomes de eventos e tarefas são constantes do
código. Cookies, cabeçalhos, corpos, parâmetros de URL, credenciais, objetos de job e
mensagens/tracebacks de exceções não são registrados.

A exceção é `sigaa_message`, no `request.completed`: o aviso do SIGAA que a matrícula não reconheceu.
Se ele só disser que não há matrículas, inclua o texto em `_NO_ENROLLMENT_MESSAGES`, no
`sigaa-client`.

Essa lista de campos se aplica ao logger estruturado `followw`; logs convencionais de outros
módulos e bibliotecas não passam por esse filtro. O frontend inicializa o PostHog quando
`VITE_POSTHOG_KEY` está configurada, com host opcional em `VITE_POSTHOG_HOST` e captura de Web Vitals.
A captura automática de interações, as pesquisas e a gravação de sessão ficam desativadas.
URLs com um pedido OAuth (`/autorizar`, inclusive no `returnTo` do login) são enviadas sem os
parâmetros.
A página `/privacidade` descreve os eventos de navegação e desempenho enviados.
