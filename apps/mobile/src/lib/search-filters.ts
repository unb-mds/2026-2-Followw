import { getOfferSemesters, searchSemester } from '@followw/core/calendar.ts';
import {
    emptySubjectFilters,
    type SubjectFilterParams
} from '@followw/core/lib/subject-filters.ts';
import { useSyncExternalStore } from 'react';

// Filtros e semestre de matérias da busca, como os parâmetros da URL no web; valem enquanto o app está aberto.
let filters = emptySubjectFilters;
let chosenSemester: string | null = null;
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
};

function notify() {
    for (const listener of listeners) listener();
}

export function setSubjectFilters(next: Partial<SubjectFilterParams>) {
    filters = { ...filters, ...next };
    notify();
}

export const clearSubjectFilters = () => setSubjectFilters(emptySubjectFilters);

export const useSubjectFilters = () => useSyncExternalStore(subscribe, () => filters);

export function setSearchSemester(semester: string | null) {
    chosenSemester = semester;
    notify();
}

/** Semestres com oferta aberta e o selecionado; fora da virada do ano, sem escolha. */
export function useSearchSemester() {
    const raw = useSyncExternalStore(subscribe, () => chosenSemester);
    const options = getOfferSemesters();
    const selected = searchSemester(raw, options);
    const select = (value: string) => {
        if (!options.includes(value)) return;
        setSearchSemester(value === options[0] ? null : value);
    };
    return { options, selected, select };
}
