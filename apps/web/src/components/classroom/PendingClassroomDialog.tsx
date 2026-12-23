import type { Classroom } from '@followw/core/queries/classrooms.ts';

import { normalizeClassNumber } from '@followw/core/lib/planned-schedule.ts';
import { subjectsQueryOptions } from '@followw/core/queries/subjects.ts';
import { useQuery } from '@tanstack/react-query';

import { LinesSkeleton, LoadingSkeleton } from '#/components/LoadingSkeleton';
import { TurmaDetails } from '#/components/search/TurmaDetails';
import { TurmaDialogContent } from '#/components/search/TurmaDialogContent';
import { Button } from '#/components/ui/button';
import { Dialog } from '#/components/ui/dialog';

/** Em processamento, a turma ainda não tem página: abre o mesmo modal da busca. */
export function PendingClassroomDialog({
    classroom,
    open,
    onOpenChange
}: {
    classroom: Classroom;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <TurmaDialogContent subject={classroom.subject} classroom={classroom}>
                <CatalogDetails classroom={classroom} />
            </TurmaDialogContent>
        </Dialog>
    );
}

function CatalogDetails({ classroom }: { classroom: Classroom }) {
    const { subject, number, semester } = classroom;
    const { data, isPending, isLoadingError, refetch } = useQuery(
        subjectsQueryOptions({ q: subject.code, semester })
    );
    if (isPending)
        return (
            <LoadingSkeleton label="Carregando detalhes da turma…" className="gap-4">
                <LinesSkeleton lines={['h-5 w-1/3', 'w-full', 'w-full', 'w-2/3']} />
            </LoadingSkeleton>
        );
    if (isLoadingError)
        return (
            <div className="flex flex-col items-center gap-3 py-6 text-center">
                <p role="alert" className="text-sm text-destructive">
                    Não foi possível carregar os detalhes da turma.
                </p>
                <Button variant="outline" size="sm" onClick={() => void refetch()}>
                    Tentar novamente
                </Button>
            </div>
        );
    // Fora do catálogo, mostra o que já se sabe da turma.
    const found = data.items.find(({ code }) => code === subject.code);
    const offer = found?.classrooms.find(
        (item) =>
            normalizeClassNumber(item.number) === normalizeClassNumber(number) &&
            item.semester === semester
    );
    return (
        <TurmaDetails
            subject={found ?? { ...subject, classrooms: [] }}
            classroom={offer ?? classroom}
        />
    );
}
