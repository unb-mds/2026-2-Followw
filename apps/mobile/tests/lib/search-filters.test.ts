import * as calendar from '@followw/core/calendar.ts';
import { emptySubjectFilters } from '@followw/core/lib/subject-filters.ts';
import { act, renderHook } from '@testing-library/react-native';

import {
    clearSubjectFilters,
    setSearchSemester,
    setSubjectFilters,
    useSearchSemester,
    useSubjectFilters
} from '@/lib/search-filters';

describe('filtros de matérias da busca', () => {
    afterEach(async () => {
        await act(async () => {
            clearSubjectFilters();
            setSearchSemester(null);
        });
        jest.restoreAllMocks();
    });

    test('mudar um filtro mantém os demais', async () => {
        const { result } = await renderHook(() => useSubjectFilters());
        await act(async () => setSubjectFilters({ days: '02' }));
        await act(async () => setSubjectFilters({ kind: ['free'] }));
        expect(result.current).toEqual({ ...emptySubjectFilters, days: '02', kind: ['free'] });
    });

    test('limpar volta aos padrões', async () => {
        const { result } = await renderHook(() => useSubjectFilters());
        await act(async () => setSubjectFilters({ hideConflicts: true }));
        await act(async () => clearSubjectFilters());
        expect(result.current).toEqual(emptySubjectFilters);
    });

    test('semestre da busca escolhe entre os semestres com oferta aberta', async () => {
        jest.spyOn(calendar, 'getOfferSemesters').mockReturnValue(['2027.1', '2026.4', '2026.2']);
        const { result } = await renderHook(() => useSearchSemester());
        expect(result.current.selected).toBe('2027.1');

        await act(async () => result.current.select('2026.4'));
        expect(result.current.selected).toBe('2026.4');

        // valor fora das opções é ignorado
        await act(async () => result.current.select('2025.1'));
        expect(result.current.selected).toBe('2026.4');
    });
});
