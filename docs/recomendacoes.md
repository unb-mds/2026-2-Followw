# Recomendações de matérias

`GET /public/subjects?recommended=true` lista, em páginas de 25, as recomendações do aluno de
graduação logado. Visitantes recebem 401. Usuários fora da graduação ou sem matriz identificada
recebem 422.

O filtro combina com os demais (`hours`, `days`, `start`, `kind`, `available`, `q`...). A resposta é
a página de `CatalogSubject` com as turmas do semestre da oferta, ordenada pelo ranking e com
`recommendation: {reasons}` em cada matéria. Score e pontos não são expostos: os motivos vêm do que
mais pesou ao que menos pesou, e o front segue essa ordem. Na busca comum, `recommendation` é
`null`. Nos critérios acumulativos, `reasons[].value` traz a quantidade medida (semestres, matérias
ou horas). Com `available`, só saem as turmas cheias: o ranking já cuida dos pré-requisitos.

Para quem está logado, cada matéria retornada pela busca ou pelas recomendações traz `kind`:
`mandatory`, `optional` (inclui complementares) ou `free` (fora da matriz). Na busca comum, a matriz
é a gravada no usuário, sem ir ao SIGAA; sem login ou sem matriz, `kind` é `null`.

Recomendações usam a sessão web por cookies; essa rota pública não aceita OAuth como sessão opcional
para personalizar os resultados.

A aba de busca aplica `recommended` para alunos de graduação enquanto não há texto, com ou sem
filtros. A pontuação não é persistida no cache offline.

O código fica em `api/modules/recommendations`: `ranking.py` é puro (sem banco ou rede),
`repository.py` só lê a matriz e o catálogo, e `service.py` sincroniza as fontes, carrega histórico
e oferta (pelo `ClassroomRepository`) e monta o ranking. O `public_subjects` aplica o ranking como
filtro e ordem do catálogo.

## Fontes e inferência

A oferta é o semestre mais recente entre as turmas gravadas, comparado por ano/período.
O seed lê o `classrooms.csv` gerado localmente para o semestre escolhido. A lotação do CSV
reflete o momento da coleta. [Como atualizar a oferta](coletas-sigaa.md).

Perfil, lista própria de turmas e menções usam `Sync.resolve` e as tarefas existentes. Cache ausente
exige sincronização; histórico sincronizado vazio é válido. Só vínculos próprios de aluno com
semestre válido até a oferta entram no histórico. A recomendação é para o próximo semestre: matérias
concluídas ou em andamento (inclusive as encerradas cuja menção ainda não foi consolidada) saem da
lista e satisfazem pré/correquisitos. Reprovações posteriores não apagam aprovações. Sem presunção
de aprovação: após a consolidação, uma tentativa sem menção conta como não cursada e pode ser
recomendada de novo; vínculos trancados ou indeferidos também não contam. Uma menção consolidada já
gravada não é apagada quando o relatório deixa de trazê-la.

As matérias concluídas têm uma única fonte, `SubjectsRepository.completed`, exposta em
`GET /me/subjects` (escopo `transcript:read`) e usada pelo ranking, pelo filtro de disponíveis, pelo
fluxograma e pela integralização estimada. Ela devolve `{código: {status, hours}}`: `approved` para
SS/MS/MM numa turma e `fulfilled` para CUMP no histórico acadêmico do SIGAA; a aprovação prevalece
quando há os dois, e a carga vem do catálogo. O histórico é lido uma vez por matrícula e curso
(`users.transcript_synced_at`), e falhas de leitura são tentadas de novo no próximo sync do perfil.
Os CUMP ficam em `user_completed_subjects`; o histórico de outra matrícula é descartado.

A matriz é inferida pelo semestre de entrada do perfil (`entry_semester`), com curso e turno do
perfil armazenado: entre as vigentes até a entrada, matrizes ativas têm prioridade, escolhendo a
vigência mais recente; se a entrada preceder todas, vale a vigência mais antiga (também preferindo
ativa). Revisão do código e ID SIGAA desempatam, e matriz de turno oposto nunca é escolhida. O turno
vem do curso resolvido pelo sync, não de uma confirmação adicional. A inferência roda a cada sync
do perfil e atualiza `users.curriculum_id` para incorporar correções do catálogo; trocar de curso
ou de matrícula a zera antes da nova leitura. A consulta pública da matriz por ingresso aplica o
mesmo filtro de turno. Sem entrada ou sem matriz elegível, o usuário fica sem matriz e a
recomendação responde como para visitante (422).

O período alvo é a mediana inferior dos períodos obrigatórios em andamento + 1. Sem eles, é o
primeiro período com menos da metade das obrigatórias concluídas; depois, o último com pendências;
se todas foram concluídas, último + 1. Códigos sem detalhes de catálogo também contam no fluxo. Sem
período inferível, permanecem os demais critérios. Atraso é uma obrigatória pendente de período
anterior ao alvo.

## Elegibilidade e score

As candidatas são matérias da matriz do aluno com turma no semestre da oferta. Matérias fora da
matriz (módulo livre) não são recomendadas; componentes optativos e complementares da matriz podem
ser. Concluídas e em andamento saem da lista. Regras são OU de grupos E. Equivalências declaradas no
catálogo excluem a candidata quando um grupo inteiro já foi concluído ou está em andamento. Esses
mesmos grupos satisfazem pré/correquisitos. A avaliação é direcional e direta, sem inferir
reciprocidade ou transitividade, e inclui requisitos fora da matriz. Correquisitos podem ser
satisfeitos pelas matérias concluídas ou por outras candidatas elegíveis para cursar junto. A lista
é reduzida até estabilizar: se uma candidata perde um correquisito que não pode ser recomendado, ela
também é removida. Isso não verifica compatibilidade de horários entre as turmas.

Critérios absolutos:

| Parcela                  | Pontos |
| ------------------------ | -----: |
| Obrigatória da matriz    |     50 |
| Próximo período do fluxo |     25 |
| Obrigatória atrasada     |     15 |
| Mesma unidade do curso   |      5 |

Critérios acumulativos:

| Parcela                            |                                Pontos |
| ---------------------------------- | ------------------------------------: |
| Cadeia mais longa (`chain_length`) |                       10 por semestre |
| Cadeia mais larga (`chain_width`)  |                         5 por matéria |
| Carga horária (`hours`)            | 1 a cada 15 h, arredondado para baixo |

As cadeias só valem para candidatas obrigatórias e usam o grafo de pré-requisitos das obrigatórias
pendentes da matriz (não aprovadas nem em andamento), com ou sem oferta. Ao montar esse grafo, se
houver grupos de pré-requisito inteiramente contidos na matriz ou nos códigos explicitamente
concluídos, só esses grupos são considerados; caso contrário, a regra original é mantida. A cadeia
mais longa conta os semestres que vêm depois da candidata (A → B → C → D vale 30); a mais larga
conta todas as descendentes, diretas ou indiretas. Basta a candidata aparecer em algum grupo de
pré-requisito considerado no grafo.

Ordenação: score decrescente, obrigatória, menor período positivo e código. Turmas cheias
permanecem; as turmas vêm como na busca comum.

## Cache e limitações

As fontes seguem SWR, `FRESH`/`FROZEN` e diretivas de entrada `Cache-Control`. `no-cache` revalida
fontes não congeladas. A resposta sempre usa `Cache-Control: no-store`.

Sessão inválida: 401. Sem filtros, visitante, usuário fora da graduação ou sem matriz: 422. Falhas
de fontes seguem os handlers existentes (502/503/504). Sem oferta ou candidatas: lista vazia.
Dispensas (DISP) e equivalências do histórico ainda não são lidas. O resultado não é uma grade
pronta nem autorização de matrícula.

## Validação local

```bash
uv sync --all-packages
uv run ruff format .
uv run pytest apps/api/tests/unit/test_recommendations.py
uv run pytest apps/api/tests/integration/recommendations
uv run pytest apps/api
uv run pytest packages/sigaa-client/tests
```

Os testes usam dados sintéticos e SIGAA simulado, sem validar produção. Testes unitários não exigem
banco; os de integração usam PostgreSQL via testcontainers e exigem Docker ativo.
