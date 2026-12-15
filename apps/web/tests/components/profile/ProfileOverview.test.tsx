import type { components } from '@followw/core/queries/schema.gen.ts';

import { getCurrentSemester } from '@followw/core/calendar.ts';
import { coursePeriod } from '@followw/core/lib/profile.ts';
import { classroomsQueryOptions } from '@followw/core/queries/classrooms.ts';
import { completedSubjectsQueryOptions } from '@followw/core/queries/completed-subjects.ts';
import { curriculumQueryOptions } from '@followw/core/queries/curriculum.ts';
import { curriculum } from '@followw/core/tests/helpers/curriculum.ts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';

import {
    AcademicPerformance,
    ProfileIdentity,
    ProgressSection
} from '#/components/profile/ProfileOverview';

import { useDom } from '../../helpers/dom';

const dom = useDom();

const user: components['schemas']['UserProfile'] = {
    name: 'NOME DISCENTE',
    registration: '202600001',
    photo: null,
    email: 'discente@aluno.unb.br',
    bio: null,
    unit: { id: 673, code: 'FCTE', name: 'CAMPUS UNB GAMA' },
    course: { id: 1, name: 'ENGENHARIA DE SOFTWARE', shift: 'DIURNO' },
    entry_semester: null,
    integralization: 62.5,
    workload: null,
    period_max_workload: null,
    ira: 3.5,
    mp: null,
    level: 'Graduação'
};

describe('ProfileIdentity', () => {
    test('mostra nome e curso legíveis e ícone sem foto', () => {
        const markup = renderToStaticMarkup(<ProfileIdentity user={user} />);
        expect(markup).toContain('Nome Discente');
        expect(markup).toContain('Engenharia de Software</p>');
        expect(markup).not.toContain('FCTE');
        expect(markup).not.toContain('<img');
    });

    test('mostra o semestre do aluno ao lado do curso no lugar da unidade', () => {
        const period = coursePeriod('2020.1', getCurrentSemester()?.semester);
        const markup = renderToStaticMarkup(
            <ProfileIdentity user={{ ...user, entry_semester: '2020.1' }} />
        );
        expect(period).not.toBeNull();
        expect(markup).toContain('Engenharia de Software');
        expect(markup).toContain(`class="whitespace-nowrap"> · ${period}º semestre</span>`);
        expect(markup).not.toContain('FCTE');
    });

    test('mostra matrícula copiável ao lado do curso, sem e-mail', () => {
        const markup = renderToStaticMarkup(<ProfileIdentity user={user} />);
        expect(markup).toContain('202600001');
        expect(markup).toContain('aria-label="Copiar matrícula"');
        expect(markup).not.toContain('mailto:');
    });

    test('mostra foto e bio quando existem', () => {
        const markup = renderToStaticMarkup(
            <ProfileIdentity user={{ ...user, photo: 'https://foto', bio: 'Olá!' }} />
        );
        expect(markup).toContain('src="https://foto"');
        expect(markup).toContain('Olá!');
    });

    test('usa o nome de exibição sem alterar o nome do SIGAA', () => {
        const markup = renderToStaticMarkup(<ProfileIdentity user={user} displayName="Ana" />);
        expect(markup).toContain('>Ana</h2>');
        expect(markup).not.toContain('Nome Discente');

        const original = renderToStaticMarkup(<ProfileIdentity user={user} displayName={null} />);
        expect(original).toContain('Nome Discente');
    });
});

describe('AcademicPerformance', () => {
    test('mostra apenas os índices disponíveis', () => {
        const markup = renderToStaticMarkup(<AcademicPerformance user={user} />);
        expect(markup).toContain('3,5');
        expect(markup).not.toContain('MP');
        expect(markup).not.toContain('Integralização');
    });

    test('some sem índices', () => {
        const markup = renderToStaticMarkup(<AcademicPerformance user={{ ...user, ira: null }} />);
        expect(markup).toBe('');
    });
});

function renderBio(scrollHeight: number) {
    Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
        configurable: true,
        get: () => scrollHeight
    });
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
        configurable: true,
        get: () => 60
    });
    return dom.testing.render(<ProfileIdentity user={{ ...user, bio: 'Bio longa' }} />);
}

describe('Bio', () => {
    afterEach(() => dom.testing.cleanup());

    test('alterna entre ler mais e ler menos quando a bio passa de 3 linhas', async () => {
        const page = renderBio(120);
        const button = await page.findByRole('button', { name: 'Ler mais' });
        expect(page.getByText('Bio longa').className).toContain('line-clamp-3');

        dom.testing.fireEvent.click(button);
        expect(page.getByRole('button', { name: 'Ler menos' })).toBeTruthy();
        expect(page.getByText('Bio longa').className).not.toContain('line-clamp-3');
    });

    test('esconde o botão quando a bio cabe em 3 linhas', () => {
        const page = renderBio(60);
        expect(page.queryByRole('button', { name: 'Ler mais' })).toBeNull();
    });
});

function renderProgress(profile: typeof user, client = new QueryClient()) {
    try {
        return renderToStaticMarkup(
            <QueryClientProvider client={client}>
                <ProgressSection user={profile} />
            </QueryClientProvider>
        );
    } finally {
        client.clear();
    }
}

describe('ProgressSection', () => {
    const workload = {
        total: 3525,
        pending_mandatory: 2175,
        pending_optional: 420,
        pending_complementary: 0,
        mandatory: null,
        optional: null,
        complementary: null
    };

    test('usa a matriz de ingresso e o histórico para mostrar o ganho de módulo livre', () => {
        const client = new QueryClient();
        client.setQueryData(classroomsQueryOptions.queryKey, [
            {
                id: 'livre',
                number: '01',
                semester: '2026.2',
                current: true,
                subject: { code: 'ML', name: 'Livre', kind: 'free', hours: 60 },
                professors: []
            }
        ]);
        client.setQueryData(
            curriculumQueryOptions(1, '2025.1').queryKey,
            curriculum({
                course_id: 1,
                sigaa_id: 2,
                code: 'M',
                matrix: 'Curso',
                entry_semester: '2025.1',
                valid_from: '2024.1',
                shift: null,
                periods: [],
                elective_max_workload: 90
            })
        );
        client.setQueryData(completedSubjectsQueryOptions.queryKey, {
            ANTIGA: { status: 'approved', hours: 60 }
        });
        const markup = renderProgress(
            {
                ...user,
                entry_semester: '2025.1',
                integralization: 50,
                workload: {
                    ...workload,
                    total: 1000,
                    pending_mandatory: 400,
                    pending_optional: 100,
                    optional: 200
                }
            },
            client
        );
        const text = markup.replace(/<[^>]*>/g, '');
        expect(text).toContain('50%+3%500h+30h');
        expect(text).toContain('Optativas100h +30h / 200h');
        expect(markup).toContain('bg-forecast" style="width:65%');
    });

    test('junta a integralização e as horas pendentes em um dl semântico', () => {
        const markup = renderProgress({ ...user, workload });
        expect(markup).toContain('Progresso');
        expect(markup).not.toContain('Carga Horária');
        expect(markup).toContain('Integralização');
        expect(markup).toContain('62,5%');
        expect(markup).toContain('<dl');
        expect(markup).toContain('Obrigatórias');
        expect(markup).toContain('2.175h');
        expect(markup).toContain('Optativas');
        expect(markup).toContain('420h');
        expect(markup).toContain('Complementares');
        expect(markup).toContain('0h');
        expect(markup).not.toContain('0 créditos');
        expect(markup).toContain('concluídas');
        expect(markup).toContain('3.525h');
    });

    test('mostra só a integralização sem carga horária', () => {
        const markup = renderProgress(user);
        expect(markup).toContain('62,5%');
        expect(markup).not.toContain('<dl');
    });

    test('mostra só a carga horária sem integralização', () => {
        const markup = renderProgress({ ...user, integralization: null, workload });
        expect(markup).not.toContain('Integralização');
        expect(markup).toContain('3.525h');
    });

    test('some sem integralização nem carga horária', () => {
        const markup = renderProgress({ ...user, integralization: null });
        expect(markup).toBe('');
    });
});
