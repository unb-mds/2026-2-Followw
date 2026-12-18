import { previewPersona, type Wrapped, type WrappedSubject } from '@followw/core/lib/wrapped.ts';
import {
    createMemoryHistory,
    createRootRoute,
    createRouter,
    RouterProvider
} from '@tanstack/react-router';
import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';

import { personaSvg } from '#/components/wrapped/PersonaArt';
import { buildStories } from '#/components/wrapped/stories';

const EMPTY: Wrapped = {
    year: 2026,
    campusYear: null,
    firstName: 'Maria',
    photo: null,
    course: 'Engenharia de Software',
    period: null,
    subjects: { count: 0, hours: 0, semesters: [] },
    attendance: null,
    leastLoved: [],
    mostLoved: null,
    professors: [],
    classmates: null,
    grades: null,
    integralization: null,
    courseProgress: null,
    persona: previewPersona('constante'),
    unlockedPersonas: [previewPersona('constante')],
    badges: [],
    badgeClaimed: false
};

const ONE_SUBJECT: Wrapped = {
    ...EMPTY,
    subjects: { count: 1, hours: 60, semesters: ['2026.2'] }
};

const subject = (absences: number): WrappedSubject => ({
    id: 'a',
    code: 'A1',
    name: 'Disciplina A1',
    presences: 5,
    absences,
    absenceRate: absences / (5 + absences)
});

function attending(absences: number): Wrapped {
    return {
        ...ONE_SUBJECT,
        attendance: {
            lessons: 5 + absences,
            presences: 5,
            absences,
            hours: 10,
            percentage: Math.round(500 / (5 + absences)),
            morning: 0,
            night: 0,
            weekdays: [1, 2, 3, 4, 5, 6].map((weekday) => ({
                weekday,
                presences: 1,
                absences: weekday === 1 ? absences : 0
            })),
            toughestWeekdays: absences ? [1] : []
        },
        leastLoved: absences ? [subject(absences)] : [],
        mostLoved: subject(absences)
    };
}

const ids = (wrapped: Wrapped) => buildStories(wrapped).map((story) => story.id);

async function renderStory(node: React.ReactNode) {
    const router = createRouter({
        routeTree: createRootRoute({ component: () => node }),
        history: createMemoryHistory({ initialEntries: ['/wrapped'] })
    });
    await router.load();
    return renderToStaticMarkup(<RouterProvider router={router} />);
}

async function renderCampusYear(campusYear: number) {
    const [, story] = buildStories({ ...ONE_SUBJECT, campusYear });
    return renderStory(story.render({ restart: () => {} }));
}

async function renderCourse(end: number) {
    const courseProgress = { start: 25, end, hours: 120 };
    const course = buildStories({ ...ONE_SUBJECT, courseProgress }).find(
        (story) => story.id === 'course'
    );
    return renderStory(course?.render({ restart: () => {} }));
}

async function renderGrades(names: string[]) {
    const story = buildStories({
        ...ONE_SUBJECT,
        grades: { counts: [{ grade: 'SS', count: 1 }], total: 1, best: names, pending: 0 }
    }).find((item) => item.id === 'grades');
    return renderStory(story?.render({ restart: () => {} }));
}

async function renderClock(morning: number, night: number) {
    const wrapped = attending(0);
    const story = buildStories({
        ...wrapped,
        attendance: { ...wrapped.attendance!, morning, night }
    }).find((item) => item.id === 'clock');
    return renderStory(story?.render({ restart: () => {} }));
}

describe('histórias do Wrapped', () => {
    test('sem turmas no ano mostra só a abertura e o aviso', () => {
        expect(ids(EMPTY)).toEqual(['intro', 'empty']);
    });

    test('logo após a abertura conta o ano na UnB, com mensagem para calouros', async () => {
        const stories = buildStories({ ...ONE_SUBJECT, campusYear: 1 });
        const markup = await renderStory(stories[1].render({ restart: () => {} }));

        expect(stories.map((story) => story.id).slice(0, 2)).toEqual(['intro', 'campus-year']);
        expect(markup).toContain('1º');
        expect(markup).toContain('Boas-vindas à sua nova vida universitária');
    });

    test('quem está há muitos anos na UnB recebe a mensagem de veterano antigo', async () => {
        const [, story] = buildStories({ ...ONE_SUBJECT, campusYear: 8 });

        expect(await renderStory(story.render({ restart: () => {} }))).toContain('segunda casa');
    });

    test('no 4º ano destaca a experiência e a partir do 5º a reta final', async () => {
        expect(await renderCampusYear(4)).toContain('Experiência é o que não falta');
        expect(await renderCampusYear(5)).toContain('formatura já aparece no horizonte');
        expect(await renderCampusYear(6)).toContain('formatura já aparece no horizonte');
    });

    test('o progresso no curso vem logo depois das matérias', async () => {
        const course = { start: 31.3, end: 35.3, hours: 120 };
        const stories = buildStories({ ...ONE_SUBJECT, campusYear: 2, courseProgress: course });
        const story = stories.find((item) => item.id === 'course');

        expect(stories.map((item) => item.id).slice(0, 4)).toEqual([
            'intro',
            'campus-year',
            'subjects',
            'course'
        ]);
        expect(await renderStory(story?.render({ restart: () => {} }))).toContain('35,3%');
    });

    test('quem integralizou 100% e cursou no ano ganha a história de formatura em 3º', async () => {
        const graduated = {
            ...ONE_SUBJECT,
            campusYear: 4,
            integralization: 100
        };
        const stories = buildStories(graduated);
        const story = stories[2];

        expect(stories.map((item) => item.id).slice(0, 4)).toEqual([
            'intro',
            'campus-year',
            'graduated',
            'subjects'
        ]);
        const markup = await renderStory(story.render({ restart: () => {} }));
        expect(markup).toContain('formou');
        expect(markup).toContain('100% do curso integralizado');
    });

    test('sem 100% de integralização ou sem turma no ano não há formatura', () => {
        expect(
            ids({
                ...ONE_SUBJECT,
                integralization: 99.9,
                courseProgress: { start: 80, end: 100, hours: 60 }
            })
        ).not.toContain('graduated');
        expect(ids({ ...EMPTY, integralization: 100 })).not.toContain('graduated');
    });

    test('só desenha o gráfico de avanço quando o curso progride', async () => {
        const markup = await renderCourse(35);
        expect(markup).toContain('<svg aria-hidden="true"');
        expect(markup.match(/<path\b/g)).toHaveLength(1);
        expect(markup).toContain('stroke-dasharray="1 2"');
        expect(markup).toContain('stroke-dashoffset="1"');
        expect(await renderCourse(25)).not.toContain('<svg');
    });

    test('mostra as menções antes dos parceiros de turma', () => {
        const wrapped: Wrapped = {
            ...ONE_SUBJECT,
            grades: { counts: [{ grade: 'SS', count: 1 }], total: 1, best: [], pending: 0 },
            classmates: { total: 1, top: [] }
        };

        expect(ids(wrapped)).toEqual([
            'intro',
            'subjects',
            'grades',
            'classmates-count',
            'classmates',
            'persona',
            'summary'
        ]);
    });

    test('as melhores menções mostram até 4 turmas e resumem o resto', async () => {
        const best = ['A', 'B', 'C', 'D', 'E', 'F'].map((name) => `Disciplina ${name}`);

        const many = await renderGrades(best);
        expect(many).toContain('Disciplina D');
        expect(many).not.toContain('Disciplina E');
        expect(many).toContain('e outras 2 turmas');
        expect(await renderGrades(best.slice(0, 5))).toContain('e outra turma');
        expect(await renderGrades(best.slice(0, 4))).not.toContain('e outra');
    });

    test('pula as histórias sem dados para contar', () => {
        expect(ids(ONE_SUBJECT)).toEqual(['intro', 'subjects', 'persona', 'summary']);
    });

    test('com muitas faltas conta o dia mais difícil e as matérias menos queridas', () => {
        const wrapped = attending(11);

        expect(ids(wrapped)).toEqual(
            expect.arrayContaining(['attendance', 'weekday', 'least-loved', 'most-loved'])
        );
        expect(ids(wrapped)).not.toContain('perfect');
    });

    test('com faltas e sem matérias menos queridas não diz que o ano não teve faltas', () => {
        const wrapped = { ...attending(70), leastLoved: [] };

        expect(ids(wrapped)).not.toContain('perfect');
        expect(ids(wrapped)).not.toContain('least-loved');
    });

    test('separa letras e números no papel com o código da matéria', async () => {
        const wrapped = {
            ...attending(5),
            leastLoved: [
                { ...subject(5), code: 'FGA0142' },
                { ...subject(2), id: 'b', code: 'SEM-CODIGO' },
                { ...subject(1), id: 'c', code: 'MAT0123' }
            ]
        };
        const story = buildStories(wrapped).find((item) => item.id === 'least-loved');
        const markup = await renderStory(story?.render({ restart: () => {} }));

        expect(markup).toContain('>FGA</span><span');
        expect(markup).toContain('>0142</span>');
        expect(markup).toContain('>SEM-CODIGO</span>');
        expect(markup.match(/data-paper-crease="\d"/g)).toEqual([
            'data-paper-crease="0"',
            'data-paper-crease="1"',
            'data-paper-crease="2"'
        ]);
    });

    test('o dia mais difícil precisa de cinco horas-aula de falta', () => {
        expect(ids(attending(4))).not.toContain('weekday');
        expect(ids(attending(4))).toContain('least-loved');
    });

    test('dias de aula com as mesmas faltas não têm dia mais difícil', () => {
        const wrapped = attending(6);
        const weekdays = [1, 2, 3, 4, 5, 6].map((weekday) => ({
            weekday,
            presences: 1,
            absences: 6
        }));

        expect(ids({ ...wrapped, attendance: { ...wrapped.attendance!, weekdays } })).not.toContain(
            'weekday'
        );
    });

    test('dois dias empatados nas faltas aparecem juntos, no plural', async () => {
        const wrapped = attending(6);
        const weekdays = wrapped.attendance!.weekdays.map((day) => ({
            weekday: day.weekday,
            presences: day.presences,
            absences: day.weekday === 3 ? 6 : day.absences
        }));
        const attendance = {
            ...wrapped.attendance!,
            weekdays,
            toughestWeekdays: [1, 3]
        };
        const story = buildStories({ ...wrapped, attendance }).find(
            (item) => item.id === 'weekday'
        )!;
        const markup = await renderStory(story.render({ restart: () => {} }));

        expect(markup).toContain('>difíceis<');
        expect(markup).toContain('Segunda-feira e Quarta-feira');
        expect(markup).toContain('em cada um desses dias');
    });

    test('sem dia mais difícil na API não há história do dia', () => {
        const wrapped = attending(6);

        expect(
            ids({ ...wrapped, attendance: { ...wrapped.attendance!, toughestWeekdays: [] } })
        ).not.toContain('weekday');
    });

    test('a frequência mostra a foto do jardim do ICC, o círculo, as horas estimadas e o aviso', async () => {
        const base = attending(1);
        const wrapped: Wrapped = {
            ...base,
            subjects: { ...base.subjects, hours: 360 },
            attendance: { ...base.attendance!, presences: 40, hours: 37, percentage: 87 }
        };
        const story = buildStories(wrapped).find((item) => item.id === 'attendance');
        const markup = await renderStory(story?.render({ restart: () => {} }));

        expect(markup).toContain('/images/wrapped/icc-jardim.webp');
        expect(markup).toContain('87');
        expect(markup).toContain('313 horas');
        expect(markup).toContain('Frequência estimada com base nas turmas registradas');
        expect(markup).not.toContain('presenças');
        expect(markup).not.toContain('37 horas');
    });

    test('a matéria mais querida tem corações subindo no fundo', async () => {
        const story = buildStories(attending(1)).find((item) => item.id === 'most-loved');
        const markup = await renderStory(story?.render({ restart: () => {} }));

        expect(markup).toContain('data-testid="wrapped-floating-hearts"');
    });

    test('os professores do ano aparecem num quadro negro com anotações em giz', async () => {
        const professor = {
            key: 'p',
            name: 'Ana',
            photo: null,
            classrooms: 1,
            hours: 2,
            subjects: ['A1']
        };
        const story = buildStories({ ...ONE_SUBJECT, professors: [professor] }).find(
            (item) => item.id === 'professors'
        );
        const markup = await renderStory(story?.render({ restart: () => {} }));

        expect(story?.className).toContain('bg-wrapped-chalkboard');
        expect(markup).toContain('data-testid="wrapped-chalkboard-backdrop"');
        expect(markup).toContain('Ana');
    });

    test('até dez faltas registradas celebra a frequência e indica que são registradas', async () => {
        const zero = attending(0);
        expect(ids(zero)).toContain('perfect');
        expect(ids(zero)).not.toContain('least-loved');
        expect(ids(zero)).not.toContain('weekday');

        const zeroStory = buildStories(zero).find((item) => item.id === 'perfect')!;
        const zeroMarkup = await renderStory(zeroStory.render({ restart: () => {} }));
        expect(zeroMarkup).toContain('>0<');
        expect(zeroMarkup).toContain('faltas');
        expect(zeroMarkup).toContain('registradas');

        const ten = attending(10);
        expect(ids(ten)).toContain('perfect');
        const tenStory = buildStories(ten).find((item) => item.id === 'perfect')!;
        const tenMarkup = await renderStory(tenStory.render({ restart: () => {} }));
        expect(tenMarkup).toContain('>10<');
        expect(tenMarkup).toContain('10 faltas registradas');

        const oneStory = buildStories(attending(1)).find((item) => item.id === 'perfect')!;
        const oneMarkup = await renderStory(oneStory.render({ restart: () => {} }));
        expect(oneMarkup).toContain('>1<');
        expect(oneMarkup).toContain('1 falta registrada');

        expect(ids(attending(11))).not.toContain('perfect');
    });

    test('todo story com conteúdo pode ser compartilhado, menos a abertura, a contagem de colegas e o resumo', () => {
        const wrapped = { ...attending(0), classmates: { total: 10, top: [] } };

        expect(
            buildStories(wrapped)
                .filter((story) => story.shareAfter == null || story.shareDisabled)
                .map((story) => story.id)
        ).toEqual(['intro', 'classmates-count', 'summary']);
    });

    test('a personalidade libera o compartilhar com apenas o atraso padrão do botão', () => {
        const persona = buildStories(attending(0)).find((story) => story.id === 'persona');

        expect(persona?.shareAfter).toBe(0);
    });

    test('o resumo preto mostra a personalidade selecionada e seu ícone branco sem fundo', async () => {
        const foguete = previewPersona('foguete');
        const multitarefas = previewPersona('multitarefas');
        const wrapped = {
            ...ONE_SUBJECT,
            persona: foguete,
            unlockedPersonas: [foguete, multitarefas]
        };

        const summary = buildStories(wrapped, { selected: 'multitarefas' }).find(
            (story) => story.id === 'summary'
        );
        const markup = await renderStory(summary?.render({ restart: () => {} }));

        expect(markup).toContain('Multitarefas');
        expect(markup).toMatch(/class="[^"]*bg-wrapped-ink[^"]*text-white"/);
        expect(markup).toContain('class="size-14 shrink-0"');
        expect(markup).toContain(encodeURIComponent(personaSvg('multitarefas', 'white')));
    });

    test('o resumo mostra o semestre depois do curso, como no perfil', async () => {
        const summary = buildStories({ ...ONE_SUBJECT, period: 5 }).find(
            (story) => story.id === 'summary'
        );

        expect(await renderStory(summary?.render({ restart: () => {} }))).toContain(
            'Engenharia de Software · 5º semestre'
        );
    });

    test.each([undefined, 'sabado'] as const)(
        'o resumo mostra Não definida sem uma escolha válida (%s)',
        async (selected) => {
            const foguete = previewPersona('foguete');
            const wrapped = {
                ...ONE_SUBJECT,
                persona: foguete,
                unlockedPersonas: [foguete, previewPersona('multitarefas')]
            };
            const summary = buildStories(wrapped, { selected }).find(
                (story) => story.id === 'summary'
            );
            const markup = await renderStory(summary?.render({ restart: () => {} }));

            expect(markup).toContain('Não definida');
            expect(markup).not.toContain(foguete.title);
        }
    );

    test('o horário das 8h escurece o céu longe do sol; o da noite não', async () => {
        const morning = await renderClock(33, 2);
        const night = await renderClock(2, 33);

        expect(morning).toContain('wrapped-sun-shade');
        expect(morning).toContain('Você');
        expect(morning).toContain('teve');
        expect(morning).toContain('aulas às 8h.');
        expect(night).not.toContain('wrapped-sun-shade');
        expect(night).toContain('Você');
        expect(night).toContain('teve');
        expect(night).toContain('aulas depois das 18h. A noite é sua.');
    });

    test('o story de manhã ou noite só aparece com pelo menos 20 aulas', () => {
        const base = attending(0);
        const withClock = (morning: number, night: number) => ({
            ...base,
            attendance: { ...base.attendance!, morning, night }
        });

        expect(ids(withClock(19, 19))).not.toContain('clock');
        expect(ids(withClock(20, 0))).toContain('clock');
        expect(ids(withClock(0, 20))).toContain('clock');
    });

    test('o resumo oferece compartilhar e baixar a imagem', async () => {
        const summary = buildStories(ONE_SUBJECT).find((story) => story.id === 'summary');
        const markup = await renderStory(summary?.render({ restart: () => {} }));

        expect(markup).toContain('Maria');
        expect(markup).toContain('Compartilhar imagem');
        expect(markup).toContain('Baixar');
        expect(markup).toContain('Ver de novo');
    });

    test('o resumo usa o papel rasgado com fitas sobre o fundo escuro', async () => {
        const summary = buildStories(ONE_SUBJECT).find((story) => story.id === 'summary');
        const markup = await renderStory(summary?.render({ restart: () => {} }));

        expect(summary?.className).toContain('bg-wrapped-black');
        expect(markup).toContain('bg-wrapped-blue/30');
        expect(markup).toContain('bg-wrapped-paper');
        expect(markup).toContain('wrapped-torn');
        expect(markup).toContain('wrapped-tape');
        expect(markup).not.toContain('Card escuro');
    });
});
