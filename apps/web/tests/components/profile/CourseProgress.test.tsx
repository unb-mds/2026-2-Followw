import type { Classroom } from '@followw/core/queries/classrooms.ts';

import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';

import type { UserProfile } from '#/queries/me';

import { CourseProgress } from '#/components/profile/CourseProgress';

import { useDom } from '../../helpers/dom';

const dom = useDom();

const user: UserProfile = {
    name: 'Discente',
    registration: '202600001',
    photo: null,
    bio: null,
    unit: null,
    course: null,
    entry_semester: null,
    integralization: 31,
    workload: {
        total: 3525,
        pending_mandatory: 1935,
        pending_optional: 480,
        pending_complementary: 0,
        mandatory: null,
        optional: null,
        complementary: null
    },
    period_max_workload: null,
    ira: null,
    mp: null,
    level: 'Graduação'
};

const text = (html: string) => html.replace(/<title>.*?<\/title>/g, '').replace(/<[^>]*>/g, '');

const current = (code: string, hours: number, kind: Classroom['subject']['kind']): Classroom => ({
    id: code,
    number: '01',
    semester: '2026.2',
    current: true,
    subject: { code, name: code, hours, kind },
    professors: []
});

describe('CourseProgress', () => {
    test('zero por cento mantém o anel vazio sem ponto de progresso concluído', () => {
        const markup = renderToStaticMarkup(
            <CourseProgress user={{ ...user, integralization: 0 }} />
        );
        expect(markup).toContain('Integralização do curso: 0%');
        expect(markup).not.toContain('stroke="var(--primary)"');
    });
    test('abre com a integralização concluída sem acréscimos', () => {
        const markup = renderToStaticMarkup(
            <CourseProgress user={user} classrooms={[current('OBR', 60, 'mandatory')]} />
        );
        expect(markup).toContain('stroke="var(--primary)"');
        expect(markup).toContain('stroke="var(--forecast)"');
        expect(markup).toContain('aria-label="Mostrar integralização em andamento"');
        expect(text(markup)).toContain('ConcluídoEm andamento31%1.110h');
        expect(text(markup)).not.toContain('+');
    });

    test('mantém a previsão abaixo de 100% enquanto faltam horas', () => {
        const { fireEvent, render } = dom.testing;
        const { getByRole, container } = render(
            <CourseProgress
                user={{
                    ...user,
                    integralization: 99.8,
                    workload: {
                        ...user.workload!,
                        total: 10000,
                        pending_mandatory: 10,
                        pending_optional: 0
                    }
                }}
                classrooms={[current('OBR', 6, 'mandatory')]}
            />
        );
        fireEvent.click(getByRole('button', { name: 'Mostrar integralização em andamento' }));
        expect(container.querySelector('svg title')?.textContent).toBe(
            'Integralização prevista: 99,9%'
        );
    });
    test('mostra conclusão, total e pendências por categoria com gráfico acessível', () => {
        const markup = renderToStaticMarkup(<CourseProgress user={user} />);
        expect(markup).toContain('Integralização do curso: 31%');
        expect(markup).toContain('1.110h');
        expect(markup).toContain('3.525h');
        expect(markup).not.toContain('Faltam');
        expect(markup).toContain('1.935h pendentes');
        expect(markup).toContain('480h pendentes');
        expect(markup).not.toContain('Em andamento');
        expect(markup).not.toContain('Não exigidas');
    });

    test('mostra concluído sobre o exigido com barra por categoria da matriz', () => {
        const markup = renderToStaticMarkup(
            <CourseProgress
                user={{
                    ...user,
                    workload: {
                        ...user.workload!,
                        mandatory: 2865,
                        optional: 660,
                        complementary: 0
                    }
                }}
            />
        );
        expect(text(markup)).toContain('930h / 2.865h');
        expect(text(markup)).toContain('180h / 660h');
        expect(text(markup)).toContain('Não exigido');
        expect(markup.match(/style="width:/g)).toHaveLength(2);
    });

    test('alterna os números sem trocar os segmentos dos gráficos', async () => {
        const matrix = {
            ...user,
            workload: { ...user.workload!, mandatory: 2865, optional: 660, complementary: 0 }
        };
        const { fireEvent, render, waitFor } = dom.testing;
        const page = render(
            <CourseProgress
                user={matrix}
                classrooms={[
                    current('OBR', 60, 'mandatory'),
                    current('OPT', 60, 'optional'),
                    current('LIVRE', 60, 'free')
                ]}
            />
        );
        const toggle = page.getByRole('button', { name: 'Mostrar integralização em andamento' });
        expect(toggle.classList.contains('text-primary')).toBe(true);
        const ringSelector = 'circle[stroke="var(--primary)"], circle[stroke="var(--forecast)"]';
        const barSelector = 'dl .bg-primary, dl .bg-forecast';
        const segments = [...page.container.querySelectorAll(ringSelector)];
        const bars = [...page.container.querySelectorAll(barSelector)];
        expect(segments).toHaveLength(2);
        expect(bars).toHaveLength(4);
        const completedNumber = await page.findByText('31');
        fireEvent.click(toggle);

        expect(
            page.getByRole('button', { name: 'Mostrar integralização concluída' }) === toggle
        ).toBe(true);
        expect(toggle.classList.contains('text-forecast-foreground')).toBe(true);
        expect(
            segments.every(
                (segment, index) => page.container.querySelectorAll(ringSelector)[index] === segment
            )
        ).toBe(true);
        expect(
            bars.every((bar, index) => page.container.querySelectorAll(barSelector)[index] === bar)
        ).toBe(true);
        expect(completedNumber.isConnected).toBe(false);
        expect(page.getByText('Em andamento')).toBeTruthy();
        expect(page.getByText('Horas previstas de 3.525h')).toBeTruthy();
        expect(page.container.textContent).toContain('990h / 2.865h');
        expect(page.container.textContent).toContain('240h / 660h');
        expect(page.container.textContent).not.toContain('+');
        await waitFor(() => expect(page.queryByText('1.230h')?.textContent).toBe('1.230h'));
        expect(
            page.getByText('1.230h').parentElement?.classList.contains('text-forecast-foreground')
        ).toBe(true);
        expect(
            page.getByText('34,9').parentElement?.classList.contains('text-forecast-foreground')
        ).toBe(true);

        fireEvent.click(toggle);
        expect(segments.every((segment) => segment.isConnected)).toBe(true);
        expect(bars.every((bar) => bar.isConnected)).toBe(true);
        expect(page.getByText('Concluído')).toBeTruthy();
        expect(toggle.classList.contains('text-primary')).toBe(true);
    });

    test('sem tipo na matriz não desenha previsão nas categorias', () => {
        const markup = renderToStaticMarkup(
            <CourseProgress
                user={{
                    ...user,
                    integralization: null,
                    workload: { ...user.workload!, mandatory: 2865, optional: 660 }
                }}
                classrooms={[current('LIVRE', 60, 'free')]}
            />
        );
        expect(markup).not.toContain('bg-forecast');
        expect(markup).not.toContain('Em andamento');
    });

    test('mantém a integralização sem estimar horas quando a carga está ausente', () => {
        const markup = renderToStaticMarkup(<CourseProgress user={{ ...user, workload: null }} />);
        expect(markup).toContain('31%');
        expect(markup).not.toContain('concluídas');
        expect(markup).not.toContain('Faltam');
        expect(markup).not.toContain('Obrigatórias');
    });

    test('mostra as horas sem inventar percentual quando não há integralização', () => {
        const markup = renderToStaticMarkup(
            <CourseProgress user={{ ...user, integralization: null }} />
        );
        expect(markup).toContain('1.110h');
        expect(markup).not.toContain('<svg');
        expect(markup).not.toContain('role="img"');
    });

    test('preserva as pendências sem exibir horas concluídas negativas', () => {
        const markup = renderToStaticMarkup(
            <CourseProgress user={{ ...user, workload: { ...user.workload!, total: 100 } }} />
        );
        expect(markup).toContain('Total do currículo');
        expect(markup).toContain('100h');
        expect(markup).not.toContain('concluídas');
        expect(markup).not.toContain('Faltam');
    });
});
