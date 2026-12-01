import type { components } from '@followw/core/queries/schema.gen.ts';

import { getCurrentSemester } from '@followw/core/calendar.ts';
import {
    academicIndexes,
    titleCase,
    truncateProfileBio,
    coursePeriod
} from '@followw/core/lib/profile.ts';
import { classroomsQueryOptions } from '@followw/core/queries/classrooms.ts';
import { useQuery } from '@tanstack/react-query';
import { Check, IdCard } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { CourseProgress } from '#/components/profile/CourseProgress';
import { Card } from '#/components/ui/card';
import { PersonPhoto } from '#/components/ui/person-photo';
import { cn } from '#/lib/shadcn';
import { ThemeSlot } from '#/themes/ThemeSlot';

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
        <header className="ui-profile-identity">
            <ThemeSlot name="profile-decor" />
            <div className="flex items-center gap-4 lg:gap-6">
                <PersonPhoto
                    src={user.photo}
                    size="lg"
                    className="ui-profile-photo lg:w-32 lg:rounded-2xl"
                />
                <div className="flex min-w-0 flex-col gap-4">
                    <div className="flex flex-col gap-1">
                        <h1 className="ui-profile-name text-2xl leading-tight font-semibold tracking-tight text-balance lg:text-3xl">
                            {displayName || titleCase(user.name)}
                        </h1>
                        <RegistrationCopy value={user.registration} />
                    </div>
                    <div className="flex flex-col gap-1">
                        <p className="ui-profile-course text-sm wrap-anywhere text-primary lg:text-lg lg:font-medium">
                            {user.course && titleCase(user.course.name)}
                            {period != null && (
                                <span className="whitespace-nowrap">
                                    {`${user.course ? ' · ' : ''}${period}º semestre`}
                                </span>
                            )}
                        </p>
                        <p className="ui-profile-level text-xs font-medium text-muted-foreground lg:text-sm">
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
                    <dl className={cn('grid gap-2 lg:gap-4', indexes.length > 1 && 'grid-cols-2')}>
                        {indexes.map((index, position) => (
                            <div
                                key={index.label}
                                className={cn(
                                    'ui-index-tile rounded-2xl border bg-card px-4 py-2 shadow-sm lg:p-5',
                                    `ui-tint-${(position % 3) + 1}`
                                )}
                            >
                                <dt className="ui-index-label text-xs font-medium text-muted-foreground">
                                    <abbr title={index.description} className="no-underline">
                                        {index.label}
                                    </abbr>
                                </dt>
                                <dd className="ui-index-value mt-1 text-2xl font-medium tracking-tight text-primary tabular-nums lg:mt-2 lg:text-4xl">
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
    const { data } = useQuery(classroomsQueryOptions);
    return <CourseProgress user={user} classrooms={data ?? []} />;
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
            <h2
                className={cn(
                    'ui-section-title px-1 text-lg font-medium lg:text-xl',
                    compact ? 'mb-2 lg:mb-4' : 'mb-4'
                )}
            >
                {title}
            </h2>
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
        <div className="mt-4 flex flex-col items-start gap-1 lg:mt-6">
            <p
                ref={ref}
                className={cn(
                    'ui-profile-bio text-sm leading-relaxed wrap-anywhere whitespace-pre-line text-muted-foreground lg:text-base',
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
                    className="ui-profile-bio-toggle text-sm font-medium text-primary"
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
                'ui-profile-registration inline-flex items-center gap-1 text-sm leading-none tabular-nums lg:gap-1.5 lg:text-base',
                copied ? 'text-primary' : 'text-muted-foreground'
            )}
        >
            <Icon aria-hidden="true" className="size-4 shrink-0" />
            <span>{value}</span>
        </button>
    );
}
