import type { SearchCategory } from '@followw/core/lib/search-categories.ts';

import { showsSubjects } from '@followw/core/lib/search-categories.ts';

import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Text } from '@/components/ui/text';
import { useSearchSemester } from '@/lib/search-filters';

/** Semestre das turmas listadas; só aparece com o verão em oferta e nas abas de matérias. */
export function SemesterSelect({
    category,
    className
}: {
    category: SearchCategory;
    className?: string;
}) {
    const { options, selected, select } = useSearchSemester();
    if (options.length < 2 || !showsSubjects(category)) return null;
    return (
        <Tabs className={className} value={selected ?? ''} onValueChange={select}>
            <TabsList accessibilityLabel="Semestre das turmas" className="mr-0">
                {options.toReversed().map((value) => (
                    <TabsTrigger key={value} value={value} className="flex-none px-2">
                        <Text className="text-sm tabular-nums">{value}</Text>
                    </TabsTrigger>
                ))}
            </TabsList>
        </Tabs>
    );
}
