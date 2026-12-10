import type { WeekLesson } from '@followw/core/queries/lessons.ts';

import { lessonsOn } from '@followw/core/lib/schedule.ts';
import { describe, expect, test } from 'bun:test';

import { TodayClassesSection } from '#/components/home/TodayClassesSection';

import { renderWithRouter } from '../../helpers/router';

const lesson = (id: string, start: string, end: string, status: WeekLesson['status']) =>
    ({
        id,
        start_time: `${start}:00`,
        end_time: `${end}:00`,
        status,
        marked: false,
        scheduled: true,
        classroom: {
            id: `turma-${id}`,
            subject: { code: id, name: `Disciplina ${id}` },
            room: 'S9'
        }
    }) satisfies WeekLesson;

const now = { date: '2026-09-17', weekday: 4, time: '15:00' };

function render(lessons: WeekLesson[], noClassReason?: string) {
    return renderWithRouter(
        <TodayClassesSection
            loggedIn
            noClassReason={noClassReason}
            isLoadingError={false}
            onRetry={() => {}}
            classes={lessonsOn(lessons, now.weekday, now.time)}
            date={now.date}
            now={now}
        />
    );
}

// o preenchimento é um scaleY; `none` é a barra cheia
const bars = (markup: string) =>
    [...markup.matchAll(/class="(w-full [^"]*)" style="transform:([^"]*)"/g)].map(
        ([, classes, transform]) => [
            classes.includes('bg-destructive') ? 'falta' : 'ok',
            transform === 'none'
                ? '100'
                : String(Number(/scaleY\(([\d.]+)\)/.exec(transform)?.[1]) * 100)
        ]
    );

describe('TodayClassesSection', () => {
    test('o trace enche com o tempo, sem vãos entre as aulas, e fica vermelho na falta', () => {
        const markup = render([
            lesson('A', '08:00', '09:50', 'falta'),
            lesson('B', '14:00', '16:00', 'nao_registrada'),
            lesson('C', '16:00', '17:50', 'presente')
        ]);
        // Aula, divisória, aula...: a divisória enche quando a aula seguinte já começou.
        expect(bars(markup)).toEqual([
            ['falta', '100'],
            ['ok', '100'],
            ['ok', '50'],
            ['ok', '0'],
            ['ok', '0']
        ]);
        expect(markup.match(/data-slot="card"/g)).toHaveLength(1);
    });

    test('aula cancelada fica riscada, com a barra vazia e sem virar a em andamento', () => {
        const markup = render([
            lesson('A', '14:00', '16:00', 'cancelada'),
            lesson('B', '16:00', '17:50', null)
        ]);
        expect(markup).toContain('line-through');
        expect(markup).toContain('Cancelada');
        expect(markup).not.toContain('Em andamento');
        expect(markup).toContain('Próxima');
        expect(bars(markup)[0]).toEqual(['ok', '0']);
    });

    test('dia sem aulas mostra o motivo vindo da semana', () => {
        const markup = render([], 'Semana Universitária 2026');
        expect(markup).toContain('Sem aulas por hoje');
        expect(markup).toContain('Semana Universitária 2026');
        expect(markup).not.toContain('Aulas do dia');
    });

    test('dia sem aulas e sem motivo mostra só o empty state, sem o título', () => {
        const markup = render([]);
        expect(markup).not.toContain('Aulas do dia');
        expect(markup).toContain('Sem aulas por hoje');
        expect(markup).toContain('Bons estudos!');
    });

    test('fim de semana sem aulas deseja bom descanso', () => {
        const saturday = { date: '2026-09-19', weekday: 6, time: '15:00' };
        const markup = renderWithRouter(
            <TodayClassesSection
                loggedIn
                isLoadingError={false}
                onRetry={() => {}}
                classes={[]}
                date={saturday.date}
                now={saturday}
            />
        );
        expect(markup).toContain('Bom descanso!');
        expect(markup).not.toContain('Bons estudos!');
    });
});
