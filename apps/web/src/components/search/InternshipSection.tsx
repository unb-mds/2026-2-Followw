import type { InternshipItem } from '@followw/core/queries/internships.ts';

import { vacanciesLabel } from '@followw/core/queries/internships.ts';
import { filterInternships, internshipsQueryOptions } from '@followw/core/queries/internships.ts';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { useState } from 'react';

import { CardSkeleton, SectionHeaderSkeleton } from '#/components/LoadingSkeleton';
import { QueryState } from '#/components/QueryState';
import { InternshipCard } from '#/components/search/InternshipCard';
import { InternshipDetailDialog } from '#/components/search/InternshipDetailDialog';
import { Button } from '#/components/ui/button';
import { Skeleton } from '#/components/ui/skeleton';
import { repeat } from '#/lib/repeat';
import { cn } from '#/lib/shadcn';

const GROUPS = [
    { label: 'Seu curso', mine: true },
    { label: 'Outros cursos', mine: false }
];

export function InternshipSection({
    internships,
    title,
    previewLimit,
    onShowAll,
    emptyMessage
}: {
    internships: InternshipItem[];
    title?: string;
    previewLimit?: number;
    onShowAll?: () => void;
    emptyMessage?: string;
}) {
    const [selected, setSelected] = useState<InternshipItem | null>(null);
    const [detailOpen, setDetailOpen] = useState(false);

    if (internships.length === 0) {
        if (!emptyMessage) return null;
        return <p className="py-8 text-center text-sm text-muted-foreground">{emptyMessage}</p>;
    }

    const items = previewLimit ? internships.slice(0, previewLimit) : internships;
    const hasMore = previewLimit ? internships.length > previewLimit : false;

    return (
        <section className="flex flex-col gap-4">
            {title && (
                <div className="flex items-baseline justify-between gap-3">
                    <div className="flex items-baseline gap-2">
                        <h2 className="text-base font-bold text-foreground">{title}</h2>
                        <span className="shrink-0 text-xs text-muted-foreground">
                            {vacanciesLabel(internships.length)}
                        </span>
                    </div>
                    {onShowAll && hasMore && (
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={onShowAll}
                            className="h-auto p-0 text-xs font-semibold text-primary hover:bg-transparent hover:underline"
                        >
                            Ver todas
                            <ArrowRight className="ml-1 size-3" aria-hidden="true" />
                        </Button>
                    )}
                </div>
            )}

            {GROUPS.map(({ label, mine }) => {
                const visible = items.filter((item) => item.is_my_course === mine);
                if (visible.length === 0) return null;
                const total = internships.filter((item) => item.is_my_course === mine).length;
                const Heading = title ? 'h3' : 'h2';
                return (
                    <div key={label} className="flex flex-col gap-2.5">
                        <div className="flex items-baseline gap-2">
                            <Heading
                                className={cn(
                                    'text-foreground',
                                    title ? 'text-sm font-semibold' : 'text-base font-bold'
                                )}
                            >
                                {label}
                            </Heading>
                            <span className="text-xs text-muted-foreground">
                                {vacanciesLabel(total)}
                            </span>
                        </div>
                        <ul aria-label={label} className="flex flex-col gap-2.5">
                            {visible.map((internship) => (
                                <li key={internship.reference} className="flex flex-col">
                                    <InternshipCard
                                        internship={internship}
                                        onClick={() => {
                                            setSelected(internship);
                                            setDetailOpen(true);
                                        }}
                                    />
                                </li>
                            ))}
                        </ul>
                    </div>
                );
            })}

            <InternshipDetailDialog
                summary={selected}
                open={detailOpen}
                onOpenChange={setDetailOpen}
            />
        </section>
    );
}

export function InternshipResults({ text }: { text: string | null }) {
    const query = useQuery(internshipsQueryOptions);

    return (
        <div aria-busy={query.isFetching} className="flex flex-col gap-5">
            <QueryState
                query={query}
                loading="Carregando ofertas de estágio…"
                error="Não foi possível carregar as ofertas de estágio."
                stale="Não foi possível atualizar as vagas. Exibindo os dados salvos."
                skeleton={<InternshipSectionSkeleton count={5} />}
            >
                {(data) => (
                    <InternshipSection
                        internships={filterInternships(data, text)}
                        emptyMessage={
                            text
                                ? 'Nenhum estágio encontrado para esta busca.'
                                : 'Nenhuma oferta de estágio disponível no momento.'
                        }
                    />
                )}
            </QueryState>
        </div>
    );
}

export function InternshipSectionSkeleton({ title, count }: { title?: boolean; count: number }) {
    return (
        <div className="flex flex-col gap-4">
            {title && <SectionHeaderSkeleton />}
            <div className="flex flex-col gap-2.5">
                <Skeleton className="h-5 w-32" />
                {repeat(count, () => (
                    <CardSkeleton
                        media="size-9 rounded-xl"
                        lines={['w-2/3', 'h-3 w-1/2']}
                        className="items-start border ring-0"
                    />
                ))}
            </div>
        </div>
    );
}
