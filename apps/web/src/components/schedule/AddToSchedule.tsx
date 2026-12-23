import type { CatalogSubject, SubjectClassroom } from '@followw/core/queries/subjects.ts';

import { canRemove } from '@followw/core/lib/planned-schedule.ts';
import { Check, Clock, Plus } from 'lucide-react';
import { m } from 'motion/react';

import { usePlannedSchedule } from '#/components/schedule/usePlannedSchedule';
import { Button } from '#/components/ui/button';
import { spring } from '#/lib/motion';
import { cn } from '#/lib/shadcn';

export function AddToSchedule({
    subject,
    classroom
}: {
    subject: CatalogSubject;
    classroom: SubjectClassroom;
}) {
    const { find, toggle } = usePlannedSchedule();
    const item = {
        ...classroom,
        code: subject.code,
        name: subject.name,
        hours: subject.hours ?? null
    };
    const entry = find(item);
    const selected = entry !== undefined;
    const status = entry?.status;
    if (entry && !canRemove(entry))
        return (
            <Button
                variant="ghost"
                size="icon"
                disabled
                className={cn(
                    'rounded-lg',
                    status === 'pending'
                        ? 'bg-warning/10 text-warning'
                        : 'bg-primary/15 text-primary'
                )}
                aria-label={`${status === 'unknown' ? 'Verificar no SIGAA' : status === 'pending' ? 'Em processamento' : 'Cursando'}: ${subject.code}, turma ${classroom.number}`}
            >
                {status !== 'enrolled' ? (
                    <Clock aria-hidden="true" />
                ) : (
                    <Check aria-hidden="true" />
                )}
            </Button>
        );

    return (
        <Button
            variant={selected ? 'destructive' : 'ghost'}
            size="icon"
            className={cn(
                'rounded-lg duration-200 motion-reduce:transition-none',
                !selected && 'bg-primary/15 text-primary hover:bg-primary/25 hover:text-primary'
            )}
            aria-pressed={selected}
            aria-label={`${selected ? 'Remover da' : 'Adicionar à'} grade: ${subject.code}, turma ${classroom.number}`}
            onClick={() => toggle(item)}
        >
            <m.span
                className="flex"
                initial={false}
                animate={{ rotate: selected ? 45 : 0 }}
                transition={spring}
            >
                <Plus aria-hidden="true" />
            </m.span>
        </Button>
    );
}
