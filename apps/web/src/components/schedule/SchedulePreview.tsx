import type { PlannedClass } from '@followw/core/lib/planned-schedule.ts';

import { weeklyGrid } from '@followw/core/lib/planned-schedule.ts';
import { CalendarDays, X } from 'lucide-react';
import { useState } from 'react';

import { useDesktop } from '#/components/DesktopContext';
import { EnrollButton } from '#/components/schedule/EnrollButton';
import { EnrollmentDone } from '#/components/schedule/EnrollmentDone';
import { ScheduleActions } from '#/components/schedule/ScheduleActions';
import { ScheduleOverview } from '#/components/schedule/ScheduleOverview';
import { useEnrollment } from '#/components/schedule/useEnrollment';
import { usePlannedSchedule } from '#/components/schedule/usePlannedSchedule';
import { SelectionBar } from '#/components/SelectionBar';
import { Button } from '#/components/ui/button';
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogTrigger
} from '#/components/ui/dialog';
import { discardChanges } from '#/lib/planned-schedule';
import { cn } from '#/lib/shadcn';

/** A grade do semestre escolhido na busca; as dos outros semestres continuam salvas. */
export function SchedulePreview({ semester }: { semester?: string }) {
    const desktop = useDesktop();
    const planned = usePlannedSchedule(true);
    const inView = (list: PlannedClass[]) =>
        semester ? list.filter((item) => item.semester === semester) : list;
    const items = inView(planned.items);
    const removals = inView(planned.removals);
    const removable = items.filter((item) => !item.status);
    const clear =
        removable.length || removals.length ? () => discardChanges(removable, removals) : undefined;
    const enrollment = useEnrollment({ items, removals });
    const { step, goTo, submitted } = enrollment;
    const [open, setOpen] = useState(false);
    const grid = weeklyGrid(items);
    const done = step === 'done';

    const content =
        done && submitted ? (
            <EnrollmentDone enrollment={submitted} />
        ) : (
            <ScheduleOverview grid={grid} removals={removals} />
        );

    if (desktop)
        return (
            <aside
                aria-label="Minha grade"
                className="schedule-panel sticky top-20 flex min-w-0 flex-col gap-3 self-start"
            >
                <div className="flex min-h-8 items-center justify-between gap-3">
                    <h2 className="text-xl font-bold tracking-tight">
                        {done ? 'Fazer matrícula' : 'Minha grade'}{' '}
                        {!done && items.length > 0 && (
                            <span className="ml-1 text-sm font-normal text-muted-foreground">
                                {items.length}
                            </span>
                        )}
                    </h2>
                    {!done && clear && (
                        <Button variant="ghost" size="sm" onClick={clear}>
                            {removals.length ? 'Desfazer' : 'Limpar'}
                        </Button>
                    )}
                </div>
                <div className="schedule-content flex flex-col overflow-hidden rounded-2xl bg-card shadow-card ring-1 ring-foreground/8">
                    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain p-4 text-sm">
                        {content}
                    </div>
                    <ScheduleActions
                        grid={grid}
                        enrollment={enrollment}
                        finish={
                            <Button className="h-10 flex-1" onClick={() => goTo('view')}>
                                Concluir
                            </Button>
                        }
                    />
                </div>
            </aside>
        );

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <SelectionBar
                label="Turmas selecionadas"
                open={items.length > 0 || enrollment.hasChanges || !!submitted}
                count={items.length}
                units={['turma', 'turmas']}
                onClear={clear}
                clearLabel={removals.length ? 'Desfazer alterações' : undefined}
            >
                <Button
                    variant="ghost"
                    size="sm"
                    className="rounded-full text-primary"
                    onClick={() => goTo('view')}
                    render={<DialogTrigger />}
                >
                    <CalendarDays aria-hidden="true" className="max-xs:hidden" />
                    Ver grade
                </Button>
                <EnrollButton
                    enrollment={enrollment}
                    size="sm"
                    className="rounded-full"
                    onSent={() => setOpen(true)}
                />
                {submitted && !enrollment.hasChanges && (
                    <Button
                        size="sm"
                        className="rounded-full"
                        onClick={() => goTo('done')}
                        render={<DialogTrigger />}
                    >
                        Ver comprovante
                    </Button>
                )}
            </SelectionBar>
            <DialogContent
                className={cn(
                    'flex max-h-9/10 flex-col gap-0 overflow-hidden rounded-2xl p-0',
                    done ? 'sm:max-w-lg' : 'sm:max-w-3xl'
                )}
                showCloseButton={false}
            >
                <div className="flex flex-col gap-3 p-4">
                    <DialogHeader className="flex-row items-center justify-between gap-3">
                        <DialogTitle>
                            {done ? 'Fazer matrícula' : 'Minha grade semanal'}
                        </DialogTitle>
                        <DialogClose
                            render={<Button variant="ghost" size="icon-sm" />}
                            aria-label={done ? 'Fechar matrícula' : 'Fechar grade semanal'}
                        >
                            <X aria-hidden="true" />
                        </DialogClose>
                    </DialogHeader>
                </div>
                {/* a folga lateral e no topo evita cortar a sombra dos cards */}
                <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-4 pt-1 pb-4">
                    {content}
                </div>
                <ScheduleActions
                    grid={grid}
                    enrollment={enrollment}
                    finish={
                        <DialogClose render={<Button className="h-10 flex-1" />}>
                            Concluir
                        </DialogClose>
                    }
                />
            </DialogContent>
        </Dialog>
    );
}
