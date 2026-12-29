import { environmentManager, type QueryKey } from '@tanstack/react-query';
import { describe, expect, test } from 'bun:test';

import { Route } from '#/routes/_app/buscar';

import { withoutSemesterChoice } from '../helpers/offer-date';
import { callRoute, fakeQueryClient, runLoader } from '../helpers/route';

withoutSemesterChoice();

interface User {
    registration: string;
    unit: { id: number; code: string | null; name: string } | null;
    level?: string;
    course?: { id: number };
    entry_semester?: string;
}

const loadWith = async (user: User | null, searchStr = '') => {
    const keys: QueryKey[] = [];
    await runLoader(Route, {
        location: { searchStr },
        context: {
            queryClient: fakeQueryClient((queryKey) => {
                keys.push(queryKey);
                return queryKey[1] === '/me' ? user : [];
            })
        }
    });
    return keys;
};

describe('loader da busca de turmas', () => {
    test('libera a página enquanto o histórico e as recomendadas ainda carregam', async () => {
        const keys: QueryKey[] = [];
        const { promise, resolve } = Promise.withResolvers<never[]>();
        const queryClient = fakeQueryClient((key) => {
            keys.push(key);
            return key[1] === '/me'
                ? { registration: '1', unit: null, level: 'Graduação' }
                : promise;
        });
        const wasServer = environmentManager.isServer();
        environmentManager.setIsServer(() => false);
        try {
            await runLoader(Route, { location: { searchStr: '' }, context: { queryClient } });
            expect(keys.map((key) => key[1])).toEqual(['/me', '/classrooms', '/public/subjects']);
        } finally {
            resolve([]);
            environmentManager.setIsServer(() => wasServer);
        }
    });

    test('ao trocar de aba inicia a consulta sem esperar pelos resultados', async () => {
        const { promise, resolve } = Promise.withResolvers<[]>();
        let started = false;
        const wasServer = environmentManager.isServer();
        environmentManager.setIsServer(() => false);
        try {
            await runLoader(Route, {
                location: { searchStr: '?q=calculo' },
                context: {
                    queryClient: fakeQueryClient((key) => {
                        if (key[1] === '/me') return null;
                        started = true;
                        return promise;
                    })
                }
            });
            expect(started).toBe(true);
        } finally {
            resolve([]);
            environmentManager.setIsServer(() => wasServer);
        }
    });

    test('sem login carrega só o perfil', async () => {
        expect((await loadWith(null)).map((key) => key[1])).toEqual(['/me']);
    });

    test('com login pré-carrega o histórico e as matérias da unidade', async () => {
        const keys = await loadWith({
            registration: '1',
            unit: { id: 673, code: 'FCTE', name: 'CAMPUS UNB GAMA' }
        });
        expect(keys.map((key) => key[1])).toEqual(['/me', '/classrooms', '/public/subjects']);
        expect(keys[2][2]).toEqual({
            params: { query: { unit: 'FCTE', semester: '2026.2', offered: true } }
        });
    });

    test.each([
        null,
        { registration: '1', unit: { id: 673, code: 'FCTE', name: 'CAMPUS UNB GAMA' } }
    ])('uma URL direta pré-carrega a busca única, com perfil %p', async (user) => {
        const keys = await loadWith(user, '?q=calculo');
        const search = keys.filter((key) => String(key[1]).startsWith('/public/'));
        expect(search).toEqual([
            [
                'get',
                '/public/search',
                { params: { query: { q: 'calculo', semester: '2026.2', offered: true } } }
            ]
        ]);
    });

    test.each(['ab', 'a'.repeat(33)])('query inválida %s pré-carrega a unidade', async (q) => {
        const keys = await loadWith(
            { registration: '1', unit: { id: 673, code: 'FCTE', name: 'CAMPUS UNB GAMA' } },
            `?q=${q}`
        );
        const subjects = keys.filter((key) => key[1] === '/public/subjects');
        expect(subjects.map((key) => key[2])).toEqual([
            { params: { query: { unit: 'FCTE', semester: '2026.2', offered: true } } }
        ]);
        expect((await loadWith(null, `?q=${q}`)).map((key) => key[1])).toEqual(['/me']);
    });

    test('mudanças na URL deixam a busca para o debounce do componente', () => {
        expect(callRoute(Route.options.shouldReload, { cause: 'stay' })).toBe(false);
        expect(callRoute(Route.options.shouldReload, { cause: 'enter' })).toBe(true);
    });
});

describe('recomendações somente na busca', () => {
    const student = {
        registration: '1',
        unit: { id: 673, code: 'FCTE', name: 'CAMPUS UNB GAMA' },
        level: 'Graduação'
    };
    test('graduação sem texto e filtros carrega recomendações em vez da lista da unidade', async () => {
        const keys = await loadWith(student);
        expect(keys.map((key) => key[1])).toEqual(['/me', '/classrooms', '/public/subjects']);
        expect(keys[2][2]).toEqual({
            params: { query: { recommended: true, semester: '2026.2', offered: true } }
        });
    });
    test('filtros de matéria continuam sobre as recomendadas', async () => {
        const keys = await loadWith(student, '?kind=optional&hideUnavailable=true');
        expect(keys.map((key) => key[1])).toEqual(['/me', '/classrooms', '/public/subjects']);
        expect(keys[2][2]).toEqual({
            params: {
                query: {
                    recommended: true,
                    semester: '2026.2',
                    offered: true,
                    available: true,
                    kind: ['optional']
                }
            }
        });
    });
    test('pesquisa usa a busca única em vez das recomendações', async () => {
        const keys = await loadWith(student, '?q=calculo');
        expect(keys.map((key) => key[1])).toEqual(['/me', '/classrooms', '/public/search']);
    });
    test('visitante não carrega recomendações', async () => {
        expect((await loadWith(null)).map((key) => key[1])).toEqual(['/me']);
    });
});

describe('loader das categorias da busca', () => {
    test('filtro de optativas pré-carrega o histórico e as ofertas filtradas', async () => {
        expect(
            await loadWith(
                { registration: '1', unit: null, course: { id: 42 }, entry_semester: '2024.1' },
                '?q=fisica&kind=optional'
            )
        ).toEqual([
            ['get', '/me'],
            ['get', '/classrooms', { params: { query: { semester: 'all' } } }],
            [
                'get',
                '/public/subjects',
                {
                    params: {
                        query: {
                            q: 'fisica',
                            semester: '2026.2',
                            offered: true,
                            kind: ['optional']
                        }
                    }
                }
            ]
        ]);
    });

    test.each([
        ['classrooms', ['/me', '/classrooms', '/public/search'], ['subjects']],
        ['all', ['/me', '/classrooms', '/public/search'], undefined],
        ['courses', ['/me', '/public/search'], ['courses']],
        ['professors', ['/me', '/public/search'], ['professors']]
    ] as const)(
        'categoria %s pré-carrega somente seus resultados',
        async (category, expected, type) => {
            const keys = await loadWith(
                {
                    registration: '1',
                    unit: { id: 673, code: 'FCTE', name: 'CAMPUS UNB GAMA' },
                    level: 'Graduação'
                },
                `?q=Carlos Silva&category=${category}`
            );
            expect(keys.map((key) => key[1])).toEqual([...expected]);
            const offered = category === 'all' || category === 'classrooms' || undefined;
            expect(keys.at(-1)?.[2]).toStrictEqual({
                params: {
                    query: {
                        q: 'Carlos Silva',
                        type,
                        offered,
                        ...(offered && { semester: '2026.2' })
                    }
                }
            });
        }
    );
    test.each([
        ['courses', '/public/courses'],
        ['professors', '/public/professors']
    ])(
        'categoria %s sem texto pré-carrega só a primeira página do catálogo',
        async (category, path) => {
            const keys = await loadWith(
                {
                    registration: '1',
                    unit: { id: 673, code: 'FCTE', name: 'CAMPUS UNB GAMA' },
                    level: 'Graduação'
                },
                `?category=${category}`
            );
            expect(keys.map((key) => key[1])).toEqual(['/me', path]);
            expect(keys.at(-1)?.[2]).toStrictEqual({
                params: { query: { q: undefined, page: 1 } }
            });
        }
    );
});
