import { ApiError } from '@followw/core/queries/errors.ts';
import { refreshQuery } from '@followw/core/queries/refresh.ts';
import { type SubjectsQuery, subjectsQueryOptions } from '@followw/core/queries/subjects.ts';
import { noop, useQuery, useQueryClient } from '@tanstack/react-query';
import { View } from 'react-native';

import { QueryState } from '@/components/QueryState';
import { SubjectPageSection } from '@/components/search/SubjectPageSection';
import { TurmaSectionSkeleton } from '@/components/search/TurmaSection';

export function SubjectResults({ query, title }: { query: SubjectsQuery; title: string }) {
    const client = useQueryClient();
    const options = subjectsQueryOptions(query);
    const result = useQuery(options);
    const error: unknown = result.error;
    const refresh = () => void refreshQuery(client, options).catch(noop);
    return (
        <View aria-busy={result.isFetching} className="gap-5">
            <QueryState
                query={result}
                loading={query.recommended ? 'Buscando recomendações...' : 'Buscando matérias...'}
                error={
                    query.kind?.length && error instanceof ApiError && error.isNotFound
                        ? 'Matriz curricular não encontrada para filtrar por tipo de matéria.'
                        : query.recommended
                          ? 'Não foi possível carregar suas recomendações.'
                          : 'Não foi possível buscar as matérias.'
                }
                stale="Não foi possível atualizar as matérias. Exibindo os dados salvos."
                skeleton={<TurmaSectionSkeleton title />}
            >
                {(data) => (
                    <SubjectPageSection
                        first={data}
                        query={query}
                        title={title}
                        refreshFirst={refresh}
                        empty={
                            query.recommended
                                ? 'Nenhuma matéria recomendada encontrada. Tente mudar os filtros.'
                                : 'Nenhuma matéria encontrada. Tente mudar a busca.'
                        }
                    />
                )}
            </QueryState>
        </View>
    );
}
