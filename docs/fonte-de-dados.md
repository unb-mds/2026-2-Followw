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
| Documentos (carteirinha e histórico em PDF; atestado de matrícula e minhas notas em HTML para impressão) | `https://sigaa.unb.br/sigaa/portais/discente/discente.jsf` | Acionados via postback no menu `menu:form_menu_discente` |
| Comprovante de matrícula (HTML para impressão) | `https://sigaa.unb.br/sigaa/portais/discente/discente.jsf` | Acionado via postback no menu `menu:form_menu_discente` |
| Ofertas de estágio | `https://sigaa.unb.br/sigaa/portais/discente/discente.jsf` | Navegação via menu do discente |
| Avaliação institucional | `https://sigaa.unb.br/sigaa/avaliacao/discente.jsf` | Acessada a partir do menu do discente em `discente.jsf` |
| Turmas (semestre atual e histórico) | `https://sigaa.unb.br/sigaa/portais/discente/turmas.jsf` | Lista completa de vínculos de turma |
| Turma virtual (tópicos, posts, avaliações, plano de ensino, frequência, estatísticas e materiais) | `https://sigaa.unb.br/sigaa/ava/index.jsf` | Telas internas abertas via postback JSF no `formMenu`; downloads de anexos aceitos nos hosts `sigaa.unb.br` e `arquivos.unb.br` |
| Participantes da turma | `https://sigaa.unb.br/sigaa/ava/participantes.jsf` | Consultada após abrir a turma correspondente |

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
