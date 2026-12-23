import type { AcademicState, FlowSubject } from '@followw/core/lib/curriculum/types.ts';

import { requirementGroups } from '@followw/core/lib/curriculum/format.ts';
import { stateLabels } from '@followw/core/lib/curriculum/model.ts';
import { titleCase } from '@followw/core/lib/profile.ts';
import { displayUnlocks, subjectLabel } from '@followw/core/lib/subject-display.ts';
import { displayedRequirements } from '@followw/core/queries/subjects.ts';
import { Link } from '@tanstack/react-router';
import { X } from 'lucide-react';

import { Prerequisites } from '#/components/search/Prerequisites';
import { Button, buttonVariants } from '#/components/ui/button';
import { DialogClose, DialogDescription, DialogTitle } from '#/components/ui/dialog';
import { cn } from '#/lib/shadcn';

function NameList({ subjects }: { subjects: Pick<FlowSubject, 'code' | 'name'>[] }) {
    return (
        <ul className="flex list-disc flex-col gap-1 pl-4">
            {subjects.map(({ code, name }) => (
                <li className="min-w-0 wrap-anywhere" key={code}>
                    {name}
                </li>
            ))}
        </ul>
    );
}

// uma alternativa vira lista simples; várias, ou as que continuam outra lista, são numeradas
function Groups({
    groups,
    start
}: {
    groups: NonNullable<ReturnType<typeof requirementGroups>>;
    start?: number;
}) {
    if (start === undefined && groups.length === 1)
        return (
            <>
                {groups[0].length > 1 && <p>Todas as disciplinas deste grupo são necessárias.</p>}
                <NameList subjects={groups[0]} />
            </>
        );
    return (
        <ol className="flex flex-col gap-2">
            {groups.map((subjects, index) => (
                <li
                    key={subjects.map(({ code }) => code).join('|')}
                    className="flex flex-col gap-1"
                >
                    <span className="text-xs">
                        Alternativa {(start ?? 0) + index + 1}
                        {subjects.length > 1 && ' · Todas as disciplinas deste grupo'}
                    </span>
                    <NameList subjects={subjects} />
                </li>
            ))}
        </ol>
    );
}

function list(requirements: Parameters<typeof requirementGroups>[0], start?: number) {
    const groups = requirementGroups(requirements);
    return (
        groups && (
            <>
                {start === undefined && groups.length > 1 && (
                    <p>Uma alternativa completa é suficiente.</p>
                )}
                <Groups groups={groups} start={start} />
            </>
        )
    );
}

export function SubjectDetails({
    subject,
    state,
    unlocks
}: {
    subject: FlowSubject;
    state?: AcademicState;
    unlocks?: FlowSubject[];
}) {
    const displayed = displayedRequirements(subject);
    const dependents = displayUnlocks(
        (unlocks ?? []).map(({ code, name, equivalences }) => ({
            code,
            name,
            same_name_equivalents: equivalences?.flatMap((group) =>
                group.length === 1 ? [group[0].code] : []
            )
        }))
    );
    const sections = [
        {
            label: 'Pré-requisitos',
            content: displayed.prerequisites?.length ? (
                <Prerequisites
                    key={subject.code}
                    preferred={displayed.prerequisites}
                    all={subject.prerequisites}
                >
                    {(groups, start) => list(groups, start)}
                </Prerequisites>
            ) : null
        },
        { label: 'Correquisitos', content: list(displayed.corequisites) },
        { label: 'Equivalências', content: list(displayed.equivalences) },
        { label: 'Equivalências específicas', content: list(displayed.specificEquivalences) },
        {
            label: 'Desbloqueia',
            content: dependents.length ? (
                <NameList
                    subjects={dependents.map((item) => ({
                        code: item.code,
                        name: subjectLabel(titleCase(item.name), item)
                    }))}
                />
            ) : null
        }
    ].filter((section) => section.content);
    return (
        <>
            <div className="flex flex-col gap-1">
                <div className="flex items-start gap-2">
                    <DialogTitle className="min-w-0 flex-1">{titleCase(subject.name)}</DialogTitle>
                    <DialogClose
                        render={
                            <Button variant="ghost" size="icon-sm" className="-mt-1 shrink-0" />
                        }
                        aria-label="Fechar detalhes da matéria"
                    >
                        <X className="size-4" aria-hidden="true" />
                    </DialogClose>
                </div>
                <DialogDescription>
                    {state && <>{stateLabels[state]} · </>}
                    {subject.period}º semestre
                </DialogDescription>
            </div>
            {sections.length > 0 && (
                <dl className="flex flex-col gap-4 text-sm">
                    {sections.map(({ label, content }) => (
                        <div key={label}>
                            <dt className="mb-1 font-bold">{label}</dt>
                            <dd className="text-muted-foreground">{content}</dd>
                        </div>
                    ))}
                </dl>
            )}
            <Link
                to="/buscar"
                search={{ q: subject.code, category: 'classrooms' }}
                className={cn(buttonVariants(), 'w-full')}
            >
                Visualizar turmas
            </Link>
        </>
    );
}
