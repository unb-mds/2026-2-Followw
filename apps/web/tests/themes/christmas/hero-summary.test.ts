import { describe, expect, test } from 'bun:test';

import { daySummary, firstName } from '#/themes/christmas/hero-summary';

const aula = (name: string, start: string, status: 'in_progress' | 'next' | 'normal') => ({
    weekday: 1,
    start,
    end: '23:59',
    status,
    item: { classroom: { subject: { name } } }
});

describe('firstName', () => {
    test('usa só o primeiro nome com a inicial maiúscula', () => {
        expect(firstName('ELIABE ALVES DOS SANTOS')).toBe('Eliabe');
        expect(firstName('  joão da silva ')).toBe('João');
    });

    test('nome vazio não quebra', () => {
        expect(firstName('')).toBe('');
    });
});

describe('daySummary', () => {
    test('sem aulas hoje', () => {
        expect(daySummary([], true, 'Hoje')).toBe('Nenhuma aula hoje. Aproveite o dia!');
    });

    test('sem aulas em outro dia cita o dia da semana', () => {
        expect(daySummary([], false, 'Quarta-feira')).toBe('Nenhuma aula em quarta-feira.');
    });

    test('aula em andamento tem prioridade sobre a próxima', () => {
        const classes = [
            aula('Cálculo 1', '08:00', 'in_progress'),
            aula('Física 1', '10:00', 'next')
        ];
        expect(daySummary(classes, true, 'Hoje')).toBe('Em andamento: Cálculo 1.');
    });

    test('mostra a próxima aula com o horário', () => {
        expect(daySummary([aula('Física 1', '10:00', 'next')], true, 'Hoje')).toBe(
            'Próxima aula às 10:00: Física 1.'
        );
    });

    test('aulas já terminadas', () => {
        expect(daySummary([aula('Cálculo 1', '08:00', 'normal')], true, 'Hoje')).toBe(
            'Sua aula de hoje já terminou.'
        );
        expect(
            daySummary(
                [aula('Cálculo 1', '08:00', 'normal'), aula('Física 1', '10:00', 'normal')],
                true,
                'Hoje'
            )
        ).toBe('Suas 2 aulas de hoje já terminaram.');
    });

    test('em outro dia conta as aulas no plural', () => {
        const classes = [aula('Cálculo 1', '08:00', 'normal'), aula('Física 1', '10:00', 'normal')];
        expect(daySummary(classes, false, 'Sexta-feira')).toBe('2 aulas em sexta-feira.');
        expect(daySummary(classes.slice(0, 1), false, 'Sexta-feira')).toBe(
            '1 aula em sexta-feira.'
        );
    });
});
