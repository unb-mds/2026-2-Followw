# Fontes de dados

O Followw UnB coleta dados diretamente dos sistemas oficiais da UnB por meio de dois pacotes
isolados no monorepo:

- **`sigaa-client`** (`packages/sigaa-client`): autenticação via CAS e scraping das páginas
  autenticadas e públicas do SIGAA.
- **`unb-browser`** (`packages/unb-browser`): coleta dos cardápios do Restaurante Universitário (RU)
  e leitura do calendário acadêmico local.

---

## `sigaa-client`

Base principal: `https://sigaa.unb.br`.

### Autenticação (CAS UnB)

| Etapa | URL |
| --- | --- |
| Login SSO (CAS) | `https://autenticacao.unb.br/sso-server/login` |
| Callback do serviço SIGAA | `https://sig.unb.br/sigaa/login/cas` |
| Entrada do portal discente | `https://sigaa.unb.br/sigaa/verPortalDiscente.do` |
| Logout | `https://sigaa.unb.br/sigaa/logar.do?dispatch=logOff` |

### Páginas autenticadas (área do discente)

| Dado coletado | URL de origem | Observações |
| --- | --- | --- |
| Perfil (nome, matrícula, curso, foto, IRA/MP) | `https://sigaa.unb.br/sigaa/portais/discente/discente.jsf` | Leitura direta do dashboard do discente |
| Edição de foto e bio | `https://sigaa.unb.br/sigaa/portais/discente/perfil.jsf` | Submissão de formulário JSF |
| Saldo e extrato do RU | `https://sigaa.unb.br/sigaa/portais/discente/discente.jsf` | Postback JSF que expande o extrato na própria página |
| Documentos (carteirinha e histórico PDF) | `https://sigaa.unb.br/sigaa/portais/discente/discente.jsf` | Acionados via postback no menu `menu:form_menu_discente` |
| Comprovante de matrícula (HTML para impressão) | `https://sigaa.unb.br/sigaa/portais/discente/discente.jsf` | Acionado via postback no menu `menu:form_menu_discente` |
| Ofertas de estágio | `https://sigaa.unb.br/sigaa/portais/discente/discente.jsf` | Navegação via menu do discente |
| Avaliação institucional | `https://sigaa.unb.br/sigaa/avaliacao/discente.jsf` | Acessada a partir do menu do discente em `discente.jsf` |
| Turmas (semestre atual e histórico) | `https://sigaa.unb.br/sigaa/portais/discente/turmas.jsf` | Lista completa de vínculos de turma |
| Turma virtual (tópicos, posts, avaliações, plano de ensino, frequência, estatísticas e materiais) | `https://sigaa.unb.br/sigaa/ava/index.jsf` | Telas internas abertas via postback JSF no `formMenu`; downloads de anexos aceitos nos hosts `sigaa.unb.br` e `arquivos.unb.br` |
| Participantes da turma | `https://sigaa.unb.br/sigaa/ava/participantes.jsf` | Consultada após abrir a turma correspondente |

### Relatórios em PDF

No perfil, **Atestado de matrícula** e **Minhas Notas** usam, respectivamente,
`POST /me/enrollment-certificate` e `POST /me/grades`. Cada emissão consulta o menu
do discente e confere a matrícula da sessão. O cliente sanitiza o HTML, incorpora
os recursos permitidos e preenche os horários sem executar scripts.
CSS, imagens e o mapeamento de `sigaa_base.css` obtido via `jawr_loader.js` compartilham
um cache por processo com TTL de 1 hora, até 64 entradas e 8 MiB. Ao atingir um
dos limites, o cliente remove as entradas mais antigas para abrir espaço.
As buscas simultâneas do mesmo recurso público são agrupadas por processo. Cada
busca usa um cliente sem cookies do aluno. HTML e PDF ficam restritos ao pedido.
Os dois relatórios seguem o download direto usado por histórico e carteirinha, que
vêm prontos do SIGAA e dispensam o Chromium.

Cada processo da API admite até 25 pedidos entre consulta ao SIGAA, fila e impressão.
A reserva ocorre após a verificação da cota e antes da consulta. Sem vaga, a API devolve
503 sem acessar o SIGAA. Após liberar a navegação, cada pedido espera até 5 s por uma
das duas vagas de impressão. A impressão tem limite de 12 s. Falha ou expiração devolve 503.
Ao replicar a API, reavalie o limite total. Os eventos `report.sigaa`, `report.queue`
e `report.print` registram separadamente as durações em milissegundos, e falhas
emitem `report.failed` com `document`, `reason` e `stage`. Falhas de capacidade, fila e
impressão também registram `in_flight`, sem textos de exceção ou dados pessoais.

#### Operação e validação

Em produção, só a API compartilha a rede interna do Chromium. O host deve permitir
o sandbox por namespaces de usuário. Confira a saúde do serviço com
`docker compose -f deploy/compose.yml ps chromium`. Para desenvolvimento, configure
`CHROMIUM_URL` com um CDP privado (padrão local `http://127.0.0.1:9222`;
`scripts/validar_relatorios.py` aceita `9222` ou `19222`).

- Com o CDP disponível, defina `TEST_CHROMIUM=1` e rode
  `uv run pytest apps/api/tests/integration/me/test_chromium.py` para conferir dois
  PDFs fictícios simultâneos, paginação A4, texto, isolamento, marcações de tabela
  e a quebra de linha dos horários com Verdana.
- Confira as fontes regular e negrito com `fc-match Verdana` e `fc-match Verdana:bold`.
  A imagem inclui Liberation Sans. Para usar Verdana, monte os arquivos licenciados
  `verdana.ttf` e `verdanab.ttf` no volume `report-fonts` antes de iniciar o Chromium.
  Confirme as fontes incorporadas no PDF. Sem esses arquivos, as quebras de linha mudam.
- Compare a impressão manual em A4 retrato com amostras curtas e longas. Confira
  logotipos, notas, horários, rodapé, paginação, seleção e ordem de leitura das tabelas.
  Use 10 mm nos dois relatórios. Confira o código do PDF no verificador
  oficial do SIGAA sem registrar os dados de autenticação.
- Em ARM64, repita lotes de 20 impressões com as mesmas entradas locais. Registre
  a mediana e o pico de memória do contêiner (`/sys/fs/cgroup/memory.peak`, cgroup v2)
  em cada execução com contêiner novo. Mantenha a configuração padrão até testar
  separadamente o fechamento da aba inicial identificada e a desativação do rasterizador
  por software, com sandbox ativo e a mesma comparação visual e de acessibilidade.

### Páginas públicas (sem login)

Para consultas abertas e [coletas em lote](coletas-sigaa) que alimentam o catálogo local:

| Dado coletado | URL de origem |
| --- | --- |
| Sessão pública inicial | `https://sigaa.unb.br/sigaa/public/home.jsf` |
| Turmas ofertadas e unidades acadêmicas | `https://sigaa.unb.br/sigaa/public/turmas/listar.jsf` |
| Disciplinas (componentes curriculares) | `https://sigaa.unb.br/sigaa/public/componentes/busca_componentes.jsf` |
| Cursos de graduação | `https://sigaa.unb.br/sigaa/public/curso/lista.jsf?nivel=G` |
| Estruturas curriculares (fluxos) | `https://sigaa.unb.br/sigaa/public/curso/curriculo.jsf` |
| Busca de docentes | `https://sigaa.unb.br/sigaa/public/docente/busca_docentes.jsf` |
| Perfil público de docente | `https://sigaa.unb.br/sigaa/public/docente/portal.jsf?siape=<siape>` |
| Disciplinas ministradas pelo docente | `https://sigaa.unb.br/sigaa/public/docente/disciplinas.jsf?siape=<siape>` |

---

## `unb-browser`

### Cardápio do Restaurante Universitário (RU)

O scraper consulta as páginas oficiais do RU para localizar os links dos PDFs semanais (extraídos
com `pdfplumber`):

| Fonte | URL |
| --- | --- |
| Página consolidada (todos os campi) | `https://ru.unb.br/cardapio-refeitorio/` |
| Campus Darcy Ribeiro | `https://ru.unb.br/cardapio/` |
| Campus Ceilândia (FCE) | `https://ru.unb.br/cardapio-ceilandia/` |
| Campus Gama (FGA) | `https://ru.unb.br/cardapio-gama/` |
| Campus Planaltina (FUP) | `https://ru.unb.br/cardapio-planaltina/` |
| Fazenda Água Limpa (FAL) | `https://ru.unb.br/cardapio-fazenda-agua-limpa/` |

### Calendário acadêmico

O calendário acadêmico usa o arquivo estático
`packages/unb-browser/unb_browser/calendar/academic_calendar.json`, mantido com base
nas [publicações da SAA](https://saa.unb.br/calendario-academico-graduacao/).
Os feriados ficam em `packages/unb-browser/unb_browser/calendar/holidays.json`, a fonte
compartilhada pela tela e pela API inclusive para datas fora dos períodos letivos.
