import { formatClassroomDate } from '@followw/core/lib/classroom-details.ts';
import { evaluationsQueryOptions } from '@followw/core/queries/institutional-evaluations.ts';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ChevronRight, ClipboardList } from 'lucide-react';

import { Badge } from '#/components/ui/badge';
import { Card } from '#/components/ui/card';
import { cn } from '#/lib/shadcn';

export function InstitutionalEvaluationSection({ today }: { today: string }) {
    const { data = [] } = useQuery(evaluationsQueryOptions);
    const evaluations = data.filter(
        (item) => item.response_starts_on <= today && today <= item.response_ends_on
    );
    if (evaluations.length === 0) return null;

    return (
        <section aria-label="Avaliação institucional" className="mb-3 flex flex-col gap-2">
            <ul className="flex flex-col gap-2">
                {evaluations.map((evaluation) => {
                    return (
                        <Card
                            as="li"
                            key={evaluation.sigaa_id}
                            size="sm"
                            className="relative px-4 py-3"
                        >
                            <Link
                                to="/avaliacao-institucional/$id"
                                params={{ id: evaluation.sigaa_id }}
                                preload={false}
                                aria-label={`${evaluation.answered ? 'Ver confirmação de' : 'Responder'} ${evaluation.title}`}
                                data-overlay
                                className="absolute inset-0 rounded-2xl transition-colors outline-none hover:bg-primary/5"
                            />
                            <div className="pointer-events-none relative flex items-center gap-3">
                                <ClipboardList
                                    className="size-5 shrink-0 text-muted-foreground"
                                    aria-hidden="true"
                                />
                                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
                                    <div className="flex min-w-0 flex-auto flex-col justify-center gap-0.5">
                                        <p className="text-sm leading-tight font-medium">
                                            Avaliação institucional
                                        </p>
                                        <p className="text-xs leading-none text-muted-foreground">
                                            {evaluation.answered ? 'Prazo: ' : 'Responda até '}
                                            <time
                                                dateTime={evaluation.response_ends_on}
                                                className={cn(
                                                    'font-medium tabular-nums',
                                                    !evaluation.answered && 'text-foreground'
                                                )}
                                            >
                                                {formatClassroomDate(evaluation.response_ends_on)}
                                            </time>
                                        </p>
                                    </div>
                                    <Badge
                                        variant="secondary"
                                        className={cn(
                                            evaluation.answered
                                                ? 'bg-primary/10 text-primary'
                                                : 'bg-warning/10 text-warning'
                                        )}
                                    >
                                        {evaluation.answered ? 'Concluída' : 'Pendente'}
                                    </Badge>
                                </div>
                                {!evaluation.answered && (
                                    <ChevronRight
                                        className="size-4 shrink-0 text-muted-foreground"
                                        aria-hidden="true"
                                    />
                                )}
                            </div>
                        </Card>
                    );
                })}
            </ul>
        </section>
    );
}
