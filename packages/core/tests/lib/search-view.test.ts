import { describe, expect, test } from 'bun:test';

import type { UserProfile } from '../../src/queries/me.ts';

import { searchPlaceholder, searchView } from '../../src/lib/search-view.ts';
import { emptySubjectFilters } from '../../src/lib/subject-filters.ts';

// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- só os campos que a busca lê
const student = { level: 'Graduação', unit: { code: 'CIC', name: 'CIC' } } as UserProfile;

describe('searchView', () => {
    test('filtro de tipo de matéria sem login pede para entrar', () => {
        const filters = { ...emptySubjectFilters, kind: ['mandatory' as const] };
        expect(searchView('all', '', null, null, filters)).toEqual({ kind: 'curriculum-login' });
    });

    test('sem texto, o aluno de graduação vê as recomendadas', () => {
        expect(searchView('all', '', null, student, emptySubjectFilters)).toEqual({
            kind: 'subjects',
            query: { recommended: true, offered: true },
            title: 'Matérias recomendadas'
        });
    });

    test('filtros de matéria continuam restringindo as recomendadas', () => {
        const filters = { ...emptySubjectFilters, kind: ['optional' as const], days: '1' };
        expect(searchView('classrooms', '', null, student, filters)).toEqual({
            kind: 'subjects',
            query: { recommended: true, offered: true, kind: ['optional'], days: '1' },
            title: 'Matérias recomendadas'
        });
    });

    test('com texto, os filtros buscam em toda a oferta', () => {
        const filters = { ...emptySubjectFilters, days: '1' };
        expect(searchView('classrooms', 'calculo', 'calculo', student, filters)).toEqual({
            kind: 'subjects',
            query: { q: 'calculo', offered: true, days: '1' },
            title: 'Matérias'
        });
    });

    test('com texto, faz a busca geral', () => {
        expect(searchView('all', 'calculo', 'calculo', student, emptySubjectFilters)).toEqual({
            kind: 'search',
            text: 'calculo',
            available: false
        });
    });

    test('sem texto, cursos e docentes mostram o catálogo', () => {
        expect(searchView('courses', '', null, null, emptySubjectFilters)).toEqual({
            kind: 'catalog',
            category: 'courses'
        });
    });

    test('a aba de estágios sempre lista o mural', () => {
        expect(searchView('internships', '', null, null, emptySubjectFilters)).toEqual({
            kind: 'internships',
            text: null
        });
    });

    test('sem recomendações, mostra as matérias da unidade do aluno', () => {
        const postgraduate: UserProfile = { ...student, level: 'Mestrado' };
        expect(searchView('classrooms', '', null, postgraduate, emptySubjectFilters)).toMatchObject(
            { kind: 'subjects', title: 'Matérias da CIC' }
        );
    });

    test('visitante sem texto nas turmas não tem lista', () => {
        expect(searchView('classrooms', '', null, undefined, emptySubjectFilters)).toBeNull();
    });
});

describe('searchPlaceholder', () => {
    test('filtro de dia faz a aba Todos usar o texto da aba Turmas', () => {
        const filters = { ...emptySubjectFilters, days: '0' };
        const classroomsLabel = searchPlaceholder('classrooms', emptySubjectFilters);

        expect(searchPlaceholder('all', emptySubjectFilters)).not.toBe(classroomsLabel);
        expect(searchPlaceholder('all', filters)).toBe(classroomsLabel);
    });
});

describe('searchView com semestre', () => {
    test('as recomendadas seguem o semestre escolhido', () => {
        expect(searchView('all', '', null, student, emptySubjectFilters, '2026.4')).toEqual({
            kind: 'subjects',
            query: { recommended: true, offered: true, semester: '2026.4' },
            title: 'Matérias recomendadas'
        });
    });

    test('a busca geral leva o semestre escolhido', () => {
        expect(
            searchView('all', 'calculo', 'calculo', student, emptySubjectFilters, '2026.4')
        ).toEqual({ kind: 'search', text: 'calculo', available: false, semester: '2026.4' });
    });
});
