import { describe, expect, test } from 'bun:test';

import { buildWrapped } from '../../../src/lib/wrapped.ts';
import { classroom, frequency, members, presences, sources, student, user } from './helpers.ts';

const professor = (name: string, siape: string | null = name) => ({
    name,
    siape,
    photo: null,
    email: null
});

describe('pessoas no Wrapped', () => {
    test('professores com mais turmas e aulas assistidas vêm primeiro, até três', () => {
        const wrapped = buildWrapped(
            sources({
                classrooms: [
                    classroom('a', { professors: [professor('ANA SOUZA', '1')] }),
                    classroom('b', { professors: [professor('BRUNO LIMA', '2')] }),
                    classroom('c', { professors: [professor('ANA SOUZA', '1')] }),
                    classroom('d', { professors: [professor('CARLA DIAS', '3')] }),
                    classroom('e', { professors: [professor('DIEGO REIS', '4')] })
                ],
                frequencies: new Map([
                    ['b', frequency(presences(2))],
                    ['d', frequency(presences(6))]
                ])
            })
        );

        expect(wrapped.professors.map((person) => person.name)).toEqual([
            'Ana Souza',
            'Carla Dias',
            'Bruno Lima'
        ]);
        expect(wrapped.professors[0]).toMatchObject({
            classrooms: 2,
            subjects: ['Disciplina A1', 'Disciplina C1']
        });
        expect(wrapped.professors[1].lessons).toBe(6);
    });

    test('professor sem SIAPE é identificado pelo nome', () => {
        const wrapped = buildWrapped(
            sources({
                classrooms: [
                    classroom('a', { professors: [professor('ANA SOUZA', null)] }),
                    classroom('b', { professors: [professor('ANA SOUZA', null)] })
                ]
            })
        );

        expect(wrapped.professors).toHaveLength(1);
        expect(wrapped.professors[0].classrooms).toBe(2);
    });

    test('colegas contam pessoas distintas, sem a própria conta', () => {
        const wrapped = buildWrapped(
            sources({
                classrooms: [classroom('a'), classroom('b')],
                members: new Map([
                    ['a', members([student(user.registration), student('1'), student('2')])],
                    ['b', members([student(user.registration), student('2'), student('3')])]
                ])
            })
        );

        expect(wrapped.classmates?.total).toBe(3);
        expect(wrapped.classmates?.top[0]).toMatchObject({ key: '2', classrooms: 2 });
    });

    test('parceiros de turma são no máximo cinco', () => {
        const everyone = Array.from({ length: 8 }, (_, index) => student(String(index)));
        const wrapped = buildWrapped(
            sources({
                classrooms: [classroom('a')],
                members: new Map([['a', members(everyone)]])
            })
        );

        expect(wrapped.classmates?.total).toBe(8);
        expect(wrapped.classmates?.top).toHaveLength(5);
    });

    test('membros de turma fora do ano não entram', () => {
        const wrapped = buildWrapped(
            sources({
                classrooms: [classroom('old', { semester: '2025.2' })],
                members: new Map([['old', members([student('1')])]])
            })
        );

        expect(wrapped.classmates).toBeNull();
    });
});
