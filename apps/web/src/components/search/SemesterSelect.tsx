import { showsSubjects } from '@followw/core/lib/search-categories.ts';

import { Tabs, TabsList, TabsTrigger } from '#/components/ui/tabs';
import { useSearchSemester, useSearchState } from '#/lib/search-params';

/** Semestre das turmas listadas; só aparece com o verão em oferta e nas abas de matérias. */
export function SemesterSelect({ className }: { className?: string }) {
    const [{ category }] = useSearchState();
    const { options, selected, select } = useSearchSemester();
    if (options.length < 2 || !showsSubjects(category)) return null;
    return (
        <Tabs
            className={className}
            value={selected}
            onValueChange={(value) => select(String(value))}
        >
            <TabsList
                aria-label="Semestre das turmas"
                className="max-lg:group-data-horizontal/tabs:h-11"
            >
                {options.toReversed().map((value) => (
                    <TabsTrigger key={value} value={value} className="px-2">
                        {value}
                    </TabsTrigger>
                ))}
            </TabsList>
        </Tabs>
    );
}
