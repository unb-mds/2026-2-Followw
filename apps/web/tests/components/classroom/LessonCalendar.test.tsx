import type { Lesson } from '@followw/core/queries/classrooms.ts';

import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';

import { LessonCalendar } from '#/components/classroom/LessonCalendar';

const lesson = (occurred_on: string, status: Lesson['status'], start_time = '08:00'): Lesson => ({
    id: `${occurred_on}:${start_time}`,
    occurred_on,
    start_time,
    end_time: null,
    status,
    absences: 0,
    marked: false
});

// a lista vem da mais recente para a mais antiga
const lessons = [
    lesson('2026-10-09', 'cancelada'),
    lesson('2026-10-07', 'nao_registrada'),
    lesson('2026-10-05', 'falta', '10:00'),
    lesson('2026-10-05', 'presente')
];

describe('LessonCalendar', () => {
    test('exibe marcadores de presença e falta no canto superior direito de cada dia', () => {
        const markup = renderToStaticMarkup(
            <LessonCalendar lessons={lessons} onMark={() => {}} pending={false} />
        );
        const day = (iso: string) =>
            markup.match(new RegExp(`data-day="${iso}"[^>]*>(.*?)</td>`))![1];

        expect(day('2026-10-05')).toContain('bg-primary');
        expect(day('2026-10-05')).toContain('bg-destructive');
        expect(day('2026-10-07')).toContain('bg-muted-foreground/40');
        expect(day('2026-10-09')).toContain('line-through');
        expect(day('2026-10-09')).not.toContain('rounded-full');
        expect(markup).toContain('aria-label="5 de outubro: presença, falta"');
        expect(markup).toContain('outubro');
    });

    test('aplica um fundo suave verde, vermelho ou neutro nos dias com aula', () => {
        const markup = renderToStaticMarkup(
            <LessonCalendar
                lessons={[
                    lesson('2026-10-08', 'presente'),
                    lesson('2026-10-07', 'nao_registrada'),
                    lesson('2026-10-05', 'falta')
                ]}
                onMark={() => {}}
                pending={false}
            />
        );
        const cell = (iso: string) =>
            markup.match(new RegExp(`<td[^>]*data-day="${iso}"[^>]*>.*?</td>`))![0];
        expect(cell('2026-10-08')).toContain('bg-primary/5');
        expect(cell('2026-10-05')).toContain('bg-destructive/5');
        expect(cell('2026-10-07')).toContain('bg-muted');
        expect(cell('2026-10-06')).not.toContain('bg-primary/5');
        expect(cell('2026-10-06')).not.toContain('bg-destructive/5');
    });

    test('mantém as células vazias de agosto na grade sem mostrar dias de outros meses', () => {
        const markup = renderToStaticMarkup(
            <LessonCalendar
                lessons={[lesson('2026-08-01', 'presente'), lesson('2026-08-31', 'presente')]}
                onMark={() => {}}
                pending={false}
            />
        );
        const blank = markup.match(/<td[^>]*data-day="2026-07-26"[^>]*>.*?<\/td>/)![0];
        expect(blank).not.toContain('border-r');
        expect(blank).not.toContain('invisible');
        expect(blank).toContain('bg-transparent');
        expect(blank).not.toContain('>26<');
        expect(blank).not.toContain('Marcar aulas');
    });

    test('exibe feriados como dias comuns sem destaque ou nome do feriado', () => {
        const markup = renderToStaticMarkup(
            <LessonCalendar lessons={lessons} onMark={() => {}} pending={false} />
        );
        const cell = (iso: string) =>
            markup.match(new RegExp(`<td[^>]*data-day="${iso}"[^>]*>.*?</td>`))![0];

        expect(cell('2026-10-12')).not.toContain('text-destructive');
        expect(cell('2026-10-12')).toContain('text-muted-foreground');
        expect(cell('2026-10-12')).toContain('aria-label="12 de outubro"');
        expect(markup).not.toContain('Nossa Senhora Aparecida');
        expect(cell('2026-10-30')).not.toContain('text-destructive');
        expect(cell('2026-10-13')).not.toContain('text-destructive');
    });
});
