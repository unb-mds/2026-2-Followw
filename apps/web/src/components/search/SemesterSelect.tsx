import { showsSubjects } from '@followw/core/lib/search-categories.ts';
import { useQueryClient } from '@tanstack/react-query';

import { Tabs, TabsList, TabsTrigger } from '#/components/ui/tabs';
import { useSearchSemester, useSearchState } from '#/lib/search-params';

const SEMESTER_PATHS = new Set<unknown>(['/public/search', '/public/subjects']);

/** Semestre das turmas listadas; só aparece com o verão em oferta e nas abas de matérias. */
export function SemesterSelect() {
    const [{ category }] = useSearchState();
    const client = useQueryClient();
    const { options, selected, select } = useSearchSemester();
    if (options.length < 2 || !showsSubjects(category)) return null;
    return (
        <Tabs
            value={selected}
            onValueChange={(value) => {
                // a lista do semestre escolhido sempre vem da API, mesmo já em cache
                void client.invalidateQueries({
                    predicate: ({ queryKey }) => SEMESTER_PATHS.has(queryKey[1]),
                    refetchType: 'none'
                });
                select(String(value));
            }}
        >
            <TabsList aria-label="Semestre das turmas">
                {options.toReversed().map((value) => (
                    <TabsTrigger key={value} value={value} className="px-2">
                        {value}
                    </TabsTrigger>
                ))}
            </TabsList>
        </Tabs>
    );
}
