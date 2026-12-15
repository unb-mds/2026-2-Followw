import type { CatalogCategory } from '../queries/catalog.ts';
import type { UserProfile } from '../queries/me.ts';
import type { SubjectsQuery } from '../queries/subjects.ts';
import type { SearchCategory } from './search-categories.ts';

import { showRecommendations } from '../queries/recommendations.ts';
import { showsSubjects } from './search-categories.ts';
import { kindsTitle, type SubjectFilterParams, subjectsQueryFrom } from './subject-filters.ts';

export type SearchView =
    | { kind: 'catalog'; category: CatalogCategory }
    | { kind: 'search'; text: string; available: boolean; semester?: string }
    | { kind: 'subjects'; query: SubjectsQuery; title: string }
    | { kind: 'curriculum-login' }
    | { kind: 'internships'; text: string | null };

/** Sem texto, a graduação vê as recomendadas, com ou sem filtros; os demais, a lista filtrada, a unidade ou o catálogo. */
export function searchView(
    category: SearchCategory,
    q: string,
    text: string | null,
    user: UserProfile | null | undefined,
    filters: SubjectFilterParams,
    semester?: string
): SearchView | null {
    const subjects = showsSubjects(category);
    const available = filters.hideUnavailable;
    if (subjects && filters.kind.length && !user) return { kind: 'curriculum-login' };
    const recommended = subjects && showRecommendations(user, { q });
    const query = subjects && subjectsQueryFrom(filters, text, { recommended, semester });
    if (query) {
        const title = recommended ? 'Matérias recomendadas' : kindsTitle(filters.kind);
        return { kind: 'subjects', query, title };
    }
    if (category === 'internships') return { kind: 'internships', text };
    if (text) return { kind: 'search', text, available, ...(semester && { semester }) };
    if (category === 'courses' || category === 'professors') return { kind: 'catalog', category };
    const unit = subjects && user?.unit?.code;
    const unitQuery = unit && subjectsQueryFrom(filters, null, { unit, semester });
    return unitQuery ? { kind: 'subjects', query: unitQuery, title: `Matérias da ${unit}` } : null;
}

const searchLabels: Record<SearchCategory, string> = {
    all: 'Busque por matéria, curso ou docente',
    classrooms: 'Busque por matéria, departamento ou horário',
    courses: 'Busque por curso',
    professors: 'Busque por docente ou departamento',
    internships: 'Busque por estágio'
};

/** Texto do campo de busca; com filtros de matéria, o texto busca só matérias. */
export function searchPlaceholder(category: SearchCategory, filters: SubjectFilterParams) {
    return showsSubjects(category) && subjectsQueryFrom(filters, null)
        ? searchLabels.classrooms
        : searchLabels[category];
}
