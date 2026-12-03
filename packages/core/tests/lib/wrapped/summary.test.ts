import { describe, expect, test } from 'bun:test';

import { buildWrapped } from '../../../src/lib/wrapped.ts';
import { classroom, frequency, lesson, post, presences, sources } from './helpers.ts';

describe('resumo do Wrapped', () => {
    test('considera só as turmas do ano que contam no semestre', () => {
        const wrapped = buildWrapped(
            sources({
                classrooms: [
                    classroom('a', { semester: '2026.1', hours: 60 }),
                    classroom('b', { semester: '2026.2', hours: 30 }),
                    classroom('c', { semester: '2026.2', status: 'trancado' }),
                    classroom('d', { semester: '2025.2' })
                ]
            })
        );

        expect(wrapped.subjects).toMatchObject({
            count: 2,
            hours: 90,
            semesters: ['2026.1', '2026.2']
        });
    });

    test('identifica a pessoa pelo primeiro nome e o curso legíveis', () => {
        const wrapped = buildWrapped(sources());

        expect(wrapped.firstName).toBe('Maria');
        expect(wrapped.course).toBe('Engenharia de Software');
    });

    test('ordena os departamentos pelo número de turmas', () => {
        const wrapped = buildWrapped(
            sources({
                classrooms: [
                    classroom('a', { unit: 'IE' }),
                    classroom('b', { unit: 'FCTE' }),
                    classroom('c', { unit: 'FCTE' })
                ]
            })
        );

        expect(wrapped.subjects.units).toEqual([
            { name: 'FCTE', count: 2 },
            { name: 'IE', count: 1 }
        ]);
    });

    test('conta os posts por tipo e acha a turma mais tagarela', () => {
        const wrapped = buildWrapped(
            sources({
                classrooms: [classroom('a'), classroom('b')],
                posts: new Map([
                    ['a', [post('news', '1'), post('material', '2'), post('assessment', '3')]],
                    ['b', [post('news', '4'), post('news', '5')]]
                ])
            })
        );

        expect(wrapped.posts).toEqual({
            materials: 1,
            news: 3,
            assessments: 1,
            chattiest: { name: 'Disciplina B1', count: 2 }
        });
    });

    test('sem posts não há história dos murais', () => {
        const wrapped = buildWrapped(
            sources({ classrooms: [classroom('a')], posts: new Map([['a', []]]) })
        );

        expect(wrapped.posts).toBeNull();
    });

    test('distribui as menções e lista as matérias com a melhor delas', () => {
        const wrapped = buildWrapped(
            sources({
                classrooms: [
                    classroom('a', { grade: 'MS' }),
                    classroom('b', { grade: 'SS' }),
                    classroom('c', { grade: 'MS' }),
                    classroom('d')
                ]
            })
        );

        expect(wrapped.grades).toEqual({
            counts: [
                { grade: 'SS', count: 1 },
                { grade: 'MS', count: 2 }
            ],
            total: 3,
            best: ['Disciplina B1']
        });
    });

    test('sem menções não há história de menções', () => {
        expect(buildWrapped(sources({ classrooms: [classroom('a')] })).grades).toBeNull();
    });

    test('quem quase não falta tem presença inabalável', () => {
        const wrapped = buildWrapped(
            sources({
                classrooms: [classroom('a')],
                frequencies: new Map([['a', frequency(presences(25))]])
            })
        );

        expect(wrapped.persona.key).toBe('inabalavel');
    });

    test('quem falta bastante vira mestre do cálculo de faltas', () => {
        const wrapped = buildWrapped(
            sources({
                classrooms: [classroom('a')],
                frequencies: new Map([
                    [
                        'a',
                        frequency([
                            ...presences(7),
                            lesson('2026-05-01', 'falta'),
                            lesson('2026-05-02', 'falta'),
                            lesson('2026-05-04', 'falta')
                        ])
                    ]
                ])
            })
        );

        expect(wrapped.persona.key).toBe('estrategista');
    });

    test('quem passa por muitos departamentos tem passaporte carimbado', () => {
        const wrapped = buildWrapped(
            sources({
                classrooms: ['IE', 'IF', 'IQ', 'FCTE'].map((unit) => classroom(unit, { unit }))
            })
        );

        expect(wrapped.persona.key).toBe('explorador');
    });

    test('sem destaque, o ritmo é constante', () => {
        expect(buildWrapped(sources({ classrooms: [classroom('a')] })).persona.key).toBe(
            'constante'
        );
    });
});
