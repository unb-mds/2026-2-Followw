import type { InstitutionalEvaluation } from '@followw/core/queries/institutional-evaluations.ts';

import { evaluationsQueryOptions } from '@followw/core/queries/institutional-evaluations.ts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, test } from 'bun:test';

import type { UserProfile } from '#/queries/me';

import { TodayDashboard } from '#/components/home/TodayDashboard';

import { renderWithRouter } from '../../helpers/router';

const user: UserProfile = {
    name: 'Discente',
    registration: '251000000',
    photo: null,
    bio: null,
    unit: null,
    course: null,
    entry_semester: null,
    integralization: null,
    workload: null,
    period_max_workload: null,
    ira: null,
    mp: null,
    level: 'Graduação'
};

const evaluation: InstitutionalEvaluation = {
    sigaa_id: 7,
    semester: '2026.2',
    title: 'Avaliação docente',
    respondent_profile: null,
    distance_learning: false,
    response_starts_on: '2026-11-19',
    response_ends_on: '2027-01-31',
    answered: false
};

function dashboard(
    profile: UserProfile | null,
    evaluations: InstitutionalEvaluation[] = [],
    date = '2026-11-28'
) {
    const day = { date, weekday: 6 };
    const client = new QueryClient();
    client.setQueryData(evaluationsQueryOptions.queryKey, evaluations);
    return renderWithRouter(
        <QueryClientProvider client={client}>
            <TodayDashboard user={profile} now={{ ...day, time: '08:00' }} day={day} label="Hoje" />
        </QueryClientProvider>
    );
}

test('avaliação pendente aparece dentro de semestre acima da contagem com prazo destacado', () => {
    const html = dashboard(user, [evaluation]);
    expect(html).toContain('href="/avaliacao-institucional/7"');
    expect(html).toContain('Pendente');
    expect(html).toContain('Responda até');
    expect(html).toContain('dateTime="2027-01-31"');
    expect(html).not.toMatch(/<h2[^>]*>Avaliação institucional/);
    expect(html.indexOf('Avaliação institucional')).toBeLessThan(
        html.indexOf('Progresso do período de aulas')
    );
    expect(html.indexOf('Avaliação institucional')).toBeGreaterThan(
        html.indexOf('aria-label="Semestre"')
    );
});

test.each<{ name: string; evaluations: InstitutionalEvaluation[] }>([
    { name: 'sem avaliações', evaluations: [] },
    { name: 'encerrada', evaluations: [{ ...evaluation, response_ends_on: '2026-11-27' }] },
    { name: 'ainda não aberta', evaluations: [{ ...evaluation, response_starts_on: '2026-11-29' }] }
])('atalho para avaliação institucional não aparece $name', ({ evaluations }) => {
    expect(dashboard(user, evaluations)).not.toContain('Avaliação institucional');
});

test('atalho para avaliação institucional não aparece sem login', () => {
    expect(dashboard(null, [evaluation])).not.toContain('Avaliação institucional');
});

test.each([
    ['2026-12-20', false],
    ['2027-01-02', false],
    ['2028-02-23', true]
] as const)('mantém a avaliação aberta e o calendário nas férias em %s', (date, fullWidth) => {
    const openEvaluation = { ...evaluation, response_ends_on: '2028-03-01' };
    const html = dashboard(user, [openEvaluation], date);
    expect(html).toContain('aria-label="Semestre"');
    expect(html).toContain('href="/avaliacao-institucional/7"');
    expect(html).toContain('href="/calendario"');
    const link = html.match(/<a[^>]*href="\/calendario"[^>]*>/)?.[0] ?? '';
    expect(link.includes('col-span-full')).toBe(fullWidth);
});

test('avaliação respondida continua visível com sua situação', () => {
    const html = dashboard(user, [{ ...evaluation, answered: true }]);
    expect(html).toContain('Avaliação institucional');
    expect(html).toContain('Concluída');
    expect(html).not.toContain('Respondida');
    expect(html).toContain('href="/avaliacao-institucional/7"');
    expect(html).toContain('Ver confirmação de');
});

test('mostra o estado sem aulas para usuário logado durante o período de aulas', () => {
    expect(dashboard(user)).toContain('Sem aulas por hoje');
});

test('oculta as aulas do dia e colapsa para uma coluna fora do período de aulas com login', () => {
    const html = dashboard(user, [], '2026-12-20');
    expect(html).not.toContain('Aulas do dia');
    expect(html).not.toContain('Sem aulas por hoje');
    expect(html).not.toContain('home-columns');
    expect(html).not.toContain('lg:col-start-2');
});

test.each(['2026-11-28', '2026-12-20'])(
    'mostra o Wrapped no lugar do convite de login para visitante em %s',
    (date) => {
        const html = dashboard(null, [], date);
        expect(html).toMatch(/href="\/login\?returnTo=%2Fwrapped"[^>]*>/);
        expect(html).toContain('Entrar para ver meu Wrapped');
        expect(html).not.toContain('Aulas do dia');
        expect(html).not.toContain('Acesse com sua matrícula UnB');
        expect(html).toContain('home-columns');
        expect(html).toContain('lg:col-start-2');
    }
);
