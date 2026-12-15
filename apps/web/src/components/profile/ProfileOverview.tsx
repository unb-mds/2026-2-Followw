import type { components } from '@followw/core/queries/schema.gen.ts';

import { getCurrentSemester } from '@followw/core/calendar.ts';
import {
    academicIndexes,
    hasCurrentFreeSubject,
    titleCase,
    truncateProfileBio,
    coursePeriod
} from '@followw/core/lib/profile.ts';
import { classroomsQueryOptions } from '@followw/core/queries/classrooms.ts';
import { completedSubjectsQueryOptions } from '@followw/core/queries/completed-subjects.ts';
import { curriculumQueryOptions } from '@followw/core/queries/curriculum.ts';
import { useQuery } from '@tanstack/react-query';
import { Check, IdCard } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { CourseProgress } from '#/components/profile/CourseProgress';
import { Card } from '#/components/ui/card';
import { PersonPhoto } from '#/components/ui/person-photo';
import { cn } from '#/lib/shadcn';

type UserProfile = components['schemas']['UserProfile'];

export function ProfileIdentity({
    user,
    displayName
}: {
    user: UserProfile;
    displayName?: string | null;
}) {
    const period = coursePeriod(user.entry_semester, getCurrentSemester()?.semester);
    return (
        <header>
            <div className="flex items-center gap-4">
                <PersonPhoto src={user.photo} size="lg" className="lg:w-28" />
                <div className="flex min-w-0 flex-col gap-4">
                    <div className="flex flex-col gap-1">
                        <h2 className="text-2xl leading-tight font-semibold tracking-tight text-balance">
                            {displayName || titleCase(user.name)}
                        </h2>
                        <RegistrationCopy value={user.registration} />
                    </div>
                    <div className="flex flex-col gap-1">
                        <p className="text-sm wrap-anywhere text-primary lg:text-base">
                            {user.course && titleCase(user.course.name)}
                            {period != null && (
                                <span className="whitespace-nowrap">
                                    {`${user.course ? ' · ' : ''}${period}º semestre`}
                                </span>
                            )}
                        </p>
                        <p className="text-xs font-medium text-muted-foreground lg:text-sm">
                            {user.level}
                        </p>
                    </div>
                </div>
            </div>
            {user.bio && <Bio text={user.bio} />}
        </header>
    );
}

export function AcademicPerformance({
    user,
    action
}: {
    user: UserProfile;
    action?: React.ReactNode;
}) {
    const indexes = academicIndexes(user);
    if (indexes.length === 0 && !action) return null;

    return (
        <ProfileSection title="Desempenho" compact>
            <Card
                size="sm"
                className="gap-0 overflow-visible bg-transparent py-0 shadow-none ring-0"
            >
                {indexes.length > 0 && (
                    <dl className={cn('grid gap-2', indexes.length > 1 && 'grid-cols-2')}>
                        {indexes.map((index) => (
                            <div
                                key={index.label}
                                className="rounded-2xl bg-card px-4 py-2 shadow-card ring-1 ring-foreground/8"
                            >
                                <dt className="text-xs font-medium text-muted-foreground">
                                    <abbr title={index.description} className="no-underline">
                                        {index.label}
                                    </abbr>
                                </dt>
                                <dd className="mt-1 text-2xl font-medium tracking-tight text-primary tabular-nums">
                                    {index.value}
                                </dd>
                            </div>
                        ))}
                    </dl>
                )}
                {action && <div className="mt-3">{action}</div>}
            </Card>
        </ProfileSection>
    );
}

export function ProgressSection({ user }: { user: UserProfile }) {
    if (user.integralization == null && !user.workload) return null;
    return (
        <ProfileSection title="Progresso do curso" compact>
            <CurrentCourseProgress user={user} />
        </ProfileSection>
    );
}

function CurrentCourseProgress({ user }: { user: UserProfile }) {
    const { data: classrooms = [] } = useQuery(classroomsQueryOptions);
    const enabled = Boolean(
        user.course && user.entry_semester && user.workload && hasCurrentFreeSubject(classrooms)
    );
    const { data: matrix } = useQuery({
        ...curriculumQueryOptions(user.course?.id ?? 0, user.entry_semester),
        enabled
    });
    const { data: completed } = useQuery({ ...completedSubjectsQueryOptions, enabled });
    return (
        <CourseProgress
            user={user}
            classrooms={classrooms}
            curriculum={enabled ? { matrix, completed } : undefined}
        />
    );
}

export function ProfileSection({
    title,
    compact = false,
    children
}: {
    title: string;
    compact?: boolean;
    children: React.ReactNode;
}) {
    return (
        <section aria-label={title}>
            <h2 className={cn('px-1 text-lg font-medium', compact ? 'mb-2' : 'mb-4')}>{title}</h2>
            {children}
        </section>
    );
}

function Bio({ text }: { text: string }) {
    const ref = useRef<HTMLParagraphElement>(null);
    const [expanded, setExpanded] = useState(false);
    const [overflowing, setOverflowing] = useState(false);

    useEffect(() => {
        const el = ref.current!;
        const measure = () => {
            if (!expanded) setOverflowing(el.scrollHeight > el.clientHeight);
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(el);
        return () => observer.disconnect();
    }, [expanded]);

    return (
        <div className="mt-4 flex flex-col items-start gap-1">
            <p
                ref={ref}
                className={cn(
                    'text-sm leading-relaxed wrap-anywhere whitespace-pre-line text-muted-foreground',
                    !expanded && 'line-clamp-3'
                )}
            >
                {truncateProfileBio(text)}
            </p>
            {(overflowing || expanded) && (
                <button
                    type="button"
                    onClick={() => setExpanded(!expanded)}
                    aria-expanded={expanded}
                    className="rounded-sm text-sm font-medium text-primary focus-visible:focus-ring"
                >
                    {expanded ? 'Ler menos' : 'Ler mais'}
                </button>
            )}
        </div>
    );
}

function RegistrationCopy({ value }: { value: string }) {
    const [copied, setCopied] = useState(false);

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(value);
        } catch {
            return;
        }
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    const label = copied ? 'Copiado' : 'Copiar matrícula';
    const Icon = copied ? Check : IdCard;

    return (
        <button
            type="button"
            onClick={copy}
            aria-label={label}
            title={label}
            className={cn(
                'inline-flex items-center gap-1 rounded-sm text-sm leading-none tabular-nums focus-visible:focus-ring',
                copied ? 'text-primary' : 'text-muted-foreground'
            )}
        >
            <Icon aria-hidden="true" className="size-4 shrink-0" />
            <span>{value}</span>
        </button>
    );
}
