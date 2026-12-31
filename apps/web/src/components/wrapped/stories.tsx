import type {
    PersonaKey,
    Wrapped,
    WrappedPerson,
    WrappedSubject
} from '@followw/core/lib/wrapped.ts';
import type { Classroom } from '@followw/core/queries/classrooms.ts';
import type { OwnedBadge } from '@followw/core/queries/followw-profile.ts';

import { FOLLOWW_INSTAGRAM_URL } from '@followw/core/lib/contact.ts';
import { plural } from '@followw/core/lib/plural.ts';
import { describeSchedule } from '@followw/core/lib/schedule.ts';
import { previewPersona, wrappedCourseLabel } from '@followw/core/lib/wrapped.ts';
import { Link } from '@tanstack/react-router';
import { Download, Heart, Info, Loader2, Moon, RotateCcw, Share2, Sun } from 'lucide-react';
import { m, useReducedMotion } from 'motion/react';
import { useState } from 'react';
import { preload } from 'react-dom';

import type { Story } from '#/components/wrapped/WrappedPlayer';

import { FollowwLogo } from '#/components/FollowwLogo';
import { BadgePicker } from '#/components/wrapped/BadgePicker';
import {
    type BackdropSubjectCard,
    CalendarGrid,
    CampusPhoto,
    ChalkboardBackdrop,
    Confetti,
    CountUp,
    FloatingHearts,
    ICC_CORRIDOR,
    ICC_GARDEN,
    Minhocao,
    Paper,
    Pop,
    Portrait,
    Rise,
    Scribble,
    SubjectCardsBackdrop,
    Tape,
    Words
} from '#/components/wrapped/effects';
import { Landmark } from '#/components/wrapped/landmarks';
import { PERSONAS, PersonaIcon } from '#/components/wrapped/PersonaArt';
import { PersonaDeck } from '#/components/wrapped/PersonaDeck';
import { WrappedOpening } from '#/components/wrapped/WrappedOpening';
import { saveFile } from '#/lib/download';
import { proxiedImage } from '#/lib/image-proxy';
import { cn } from '#/lib/shadcn';
import {
    classmateName,
    createWrappedPng,
    shareImage,
    wrappedColumns,
    wrappedStats
} from '#/lib/wrapped-image';

const WEEKDAYS = [
    'Domingo',
    'Segunda-feira',
    'Terça-feira',
    'Quarta-feira',
    'Quinta-feira',
    'Sexta-feira',
    'Sábado'
];
const WEEKDAYS_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const number = (value: number) => value.toLocaleString('pt-BR');

function Page({ className, children }: { className?: string; children: React.ReactNode }) {
    return (
        <div
            className={cn(
                'relative z-10 flex h-full flex-col justify-center gap-6 px-7 pt-24 pb-28',
                className
            )}
        >
            {children}
        </div>
    );
}

const Title = ({
    text,
    delay = 0,
    className
}: {
    text: string;
    delay?: number;
    className?: string;
}) => (
    <h2 className={cn('text-4xl leading-none font-black tracking-tighter text-balance', className)}>
        <Words text={text} delay={delay} />
    </h2>
);

const CAMPUS_YEARS: [from: number, message: string][] = [
    [7, 'A UnB já é praticamente sua segunda casa. Poucos conhecem cada canto daqui como você.'],
    [
        5,
        'Você já viu calouro virar veterano e prédio mudar de lugar. Experiência é o que não falta.'
    ],
    [3, 'Você já virou referência pra quem acabou de chegar.'],
    [2, 'O caminho até o RU você já faz de olhos fechados.'],
    [1, 'Boas-vindas à sua nova vida universitária! Sua trajetória está só começando.']
];

// o ano repetido de cima para baixo, sumindo como um degradê
const YEAR_ECHOES = [
    'text-wrapped-ink/20',
    'text-wrapped-ink/12',
    'text-wrapped-ink/6',
    'text-wrapped-ink/3'
];

function CampusYear({ year, campusYear }: { year: number; campusYear: number }) {
    const [, message] = CAMPUS_YEARS.find(([from]) => campusYear >= from)!;
    return (
        <>
            <div aria-hidden className="absolute top-12 -right-2 flex flex-col items-end">
                {YEAR_ECHOES.map((tone, index) => (
                    <m.span
                        key={tone}
                        className={cn('text-9xl leading-none font-black tracking-tighter', tone)}
                        initial={{ opacity: 0, y: -24 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.6, ease: 'easeOut', delay: 0.1 + index * 0.12 }}
                    >
                        {year}
                    </m.span>
                ))}
            </div>
            <Page>
                <Title text="Este ano foi o seu" delay={0.5} className="text-4xl" />
                <Pop delay={1.1} rotate={8} className="w-fit">
                    <span className="block text-9xl leading-none font-black tracking-tighter">
                        <CountUp
                            value={campusYear}
                            delay={1.2}
                            duration={1}
                            format={(value) => `${Math.round(value)}º`}
                        />
                    </span>
                </Pop>
                <Rise delay={1.5} className="relative w-fit text-4xl font-black tracking-tighter">
                    ano na UnB.
                    <Scribble
                        shape="underline"
                        className="inset-x-0 -bottom-3 h-4 w-full text-wrapped-ink"
                        delay={2}
                    />
                </Rise>
                <Rise delay={2.1} className="max-w-xs text-lg font-medium">
                    {message}
                </Rise>
            </Page>
        </>
    );
}

// partículas de portal subindo, em colunas e tons fixos
const PORTAL_SPARKS = Array.from({ length: 18 }, (_, index) => ({
    left: (index * 29 + 7) % 100,
    size: index % 3 === 0 ? 'size-2' : 'size-1',
    tone: index % 2 ? 'bg-wrapped-amethyst' : 'bg-wrapped-purple',
    duration: 4 + (index % 5)
}));

function PortalSparks() {
    return (
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
            {PORTAL_SPARKS.map((spark, index) => (
                <m.span
                    key={spark.left}
                    className={cn('absolute -bottom-4', spark.size, spark.tone)}
                    style={{ left: `${spark.left}%` }}
                    initial={{ y: 0, opacity: 0 }}
                    animate={{ y: '-110vh', opacity: [0, 1, 1, 0] }}
                    transition={{
                        duration: spark.duration,
                        repeat: Infinity,
                        ease: 'linear',
                        delay: (index % 7) * 0.6
                    }}
                />
            ))}
        </div>
    );
}

/** Canudo de formatura: tubo com tampas douradas e laço no meio. */
function GraduationTube({ className }: { className?: string }) {
    return (
        <svg aria-hidden viewBox="0 0 240 80" className={cn('drop-shadow-lg', className)}>
            <rect x="30" y="26" width="180" height="28" className="fill-wrapped-black" />
            <rect x="30" y="31" width="180" height="5" className="fill-white/20" />
            <rect x="24" y="23" width="16" height="34" rx="3" className="fill-wrapped-gold" />
            <rect x="200" y="23" width="16" height="34" rx="3" className="fill-wrapped-gold" />
            <rect x="24" y="27" width="16" height="4" className="fill-white/35" />
            <rect x="200" y="27" width="16" height="4" className="fill-white/35" />
            <ellipse cx="216" cy="40" rx="6" ry="17" className="fill-wrapped-amber" />
            <rect x="112" y="26" width="12" height="28" className="fill-wrapped-red" />
            <path d="M116 30L106 72M120 30L132 70" className="stroke-wrapped-red stroke-5" />
            <path d="M118 26C104 6 90 12 100 26Z" className="fill-wrapped-red" />
            <path d="M118 26C132 6 146 12 136 26Z" className="fill-wrapped-red" />
            <circle cx="118" cy="26" r="5" className="fill-wrapped-garnet" />
        </svg>
    );
}

function Graduated({ wrapped }: { wrapped: Wrapped }) {
    return (
        <>
            <PortalSparks />
            <Page className="items-center text-center">
                <Pop delay={0.6} rotate={-14} className="w-full">
                    <m.div
                        animate={{ y: [0, -8, 0], rotate: [-4, 2, -4] }}
                        transition={{
                            duration: 4,
                            repeat: Infinity,
                            ease: 'easeInOut',
                            delay: 1.4
                        }}
                    >
                        <GraduationTube className="w-full" />
                    </m.div>
                </Pop>
                <Title text="Você se formou este ano!" delay={1.2} className="text-5xl" />
                <Rise delay={2} className="max-w-xs text-lg text-white/80">
                    100% do curso integralizado. Parabéns, {wrapped.firstName}, você conseguiu!
                </Rise>
            </Page>
        </>
    );
}

const decimalFormatter = new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1
});
const decimal = (value: number) => decimalFormatter.format(value);

function CourseGraph() {
    const reducedMotion = useReducedMotion();
    return (
        <svg
            aria-hidden
            className="pointer-events-none -mx-7 h-44 min-h-0 text-wrapped-concrete/55 sm:h-52"
            viewBox="0 0 400 148"
            preserveAspectRatio="none"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
        >
            <m.path
                d="M2 127L66 77L109 138L247 47L307 111L395 7L377 14L395 7L390 26"
                pathLength={1}
                strokeDasharray="1 2"
                initial={reducedMotion ? false : { strokeDashoffset: 1 }}
                animate={{ strokeDashoffset: 0 }}
                transition={{ duration: 1.55, ease: 'easeInOut', delay: reducedMotion ? 0 : 1.4 }}
            />
        </svg>
    );
}

function Course({
    course,
    percentile
}: {
    course: NonNullable<Wrapped['courseProgress']>;
    percentile?: number | null;
}) {
    const gain = Math.max(0, course.end - course.start);
    return (
        <Page className={gain > 0 ? 'justify-end gap-5 pt-16 pb-24' : undefined}>
            <Title text="E o seu curso andou" />
            <p className="flex items-baseline gap-1 text-7xl leading-none font-black tracking-tighter">
                +<CountUp value={gain} delay={0.6} duration={1.6} format={decimal} />
                <span className="text-5xl">%</span>
            </p>
            <Rise delay={1} className="text-2xl leading-tight font-black">
                da integralização em um ano.
            </Rise>
            <div className="flex flex-col gap-2">
                <div className="relative h-8 overflow-hidden bg-wrapped-ink/15 wrapped-tape">
                    <m.div
                        className="absolute inset-y-0 left-0 origin-left bg-wrapped-ink"
                        style={{ width: `${course.start}%` }}
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: 1 }}
                        transition={{
                            type: 'spring',
                            bounce: 0,
                            visualDuration: 0.8,
                            delay: 1.2
                        }}
                    />
                    <m.div
                        className="absolute inset-y-0 origin-left bg-wrapped-paper"
                        style={{ left: `${course.start}%`, width: `${gain}%` }}
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: 1 }}
                        transition={{
                            type: 'spring',
                            bounce: 0.3,
                            visualDuration: 0.8,
                            delay: 1.9
                        }}
                    />
                </div>
                <Rise delay={2.2} className="flex justify-between text-sm font-bold">
                    <span>Começo do ano: {decimal(course.start)}%</span>
                    <span>Agora: {decimal(course.end)}%</span>
                </Rise>
            </div>
            {percentile != null && (
                <Rise delay={2.9} className="max-w-xs text-lg font-medium">
                    Você integralizou mais que{' '}
                    <strong className="font-black text-wrapped-ink">{percentile}%</strong> dos
                    alunos do seu curso.
                </Rise>
            )}
            {gain > 0 && <CourseGraph />}
        </Page>
    );
}

function Subjects({ wrapped: { year, subjects } }: { wrapped: Wrapped }) {
    return (
        <Page>
            <Title text={`Em ${year}, você encarou`} />
            <div className="flex flex-col">
                <span className="relative w-fit text-9xl leading-none font-black tracking-tighter text-wrapped-ipe">
                    <CountUp value={subjects.count} delay={0.6} />
                    {/* o círculo espera a contagem acabar: o número alarga enquanto conta */}
                    <Scribble
                        shape="circle"
                        className="-inset-x-8 -inset-y-4 text-wrapped-paper"
                        delay={2.1}
                    />
                </span>
                <Rise delay={0.9} className="text-5xl font-black tracking-tighter">
                    {subjects.count === 1 ? 'matéria' : 'matérias'}
                </Rise>
            </div>
            {subjects.hours > 0 && (
                <Rise delay={1.6} className="text-xl font-medium text-wrapped-paper/85">
                    somando{' '}
                    <strong className="font-black text-white">
                        <CountUp value={subjects.hours} delay={1.6} />h
                    </strong>{' '}
                    de carga
                    <br />
                    horária.
                </Rise>
            )}
            <ul className="flex flex-wrap gap-4">
                {subjects.semesters.map((semester, index) => (
                    <li key={semester} className="flex">
                        <Paper
                            delay={2.2 + index * 0.15}
                            rotate={index % 2 ? 3 : -3}
                            tapes="corner"
                            paperClassName="px-5 py-2 text-lg font-black"
                        >
                            {semester}
                        </Paper>
                    </li>
                ))}
            </ul>
        </Page>
    );
}

// depois de desenhado; sai da tela antes do botão de compartilhar (3 s + 0,5 s)
const BUS_DEPARTURE = 2;

function Attendance({
    attendance,
    subjectsHours,
    hoursPercentile
}: {
    attendance: NonNullable<Wrapped['attendance']>;
    subjectsHours: number;
    hoursPercentile?: number | null;
}) {
    const estimatedHours = Math.round((subjectsHours * attendance.percentage) / 100);
    return (
        <div className="@container-size/wrapped relative size-full">
            <CampusPhoto
                src={ICC_GARDEN}
                className="-top-6 -right-10 h-2/5 w-4/5 rotate-6 mask-b-from-20% mask-b-to-90% mix-blend-luminosity"
                opacity={0.35}
                delay={0.2}
            />
            <m.div
                aria-hidden
                className="pointer-events-none absolute inset-x-0 bottom-4 h-0.5 origin-left rounded-full bg-white opacity-30"
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.8, ease: 'easeInOut', delay: 0.3 }}
            />
            {/* o ônibus treme, arranca e some antes do botão de compartilhar */}
            <m.div
                aria-hidden
                className="pointer-events-none absolute bottom-2 -left-4 h-28 w-60 text-white opacity-30"
                animate={{ x: [0, -3, 2, -2, 0, '240%'], rotate: [0, 0, 0, 0, -2, 0] }}
                transition={{
                    delay: BUS_DEPARTURE,
                    duration: 1.6,
                    times: [0, 0.1, 0.2, 0.3, 0.42, 1],
                    ease: ['linear', 'linear', 'linear', 'linear', 'easeIn']
                }}
            >
                <Landmark name="onibus" className="inset-0 size-full" delay={0.3} />
            </m.div>
            <Page className="items-center pb-24 text-center wrapped-short:gap-3 wrapped-short:pt-14 wrapped-short:pb-20">
                <div className="flex flex-1 flex-col items-center justify-center gap-6 wrapped-short:gap-3">
                    <Title text="Sua frequência no ano" className="wrapped-short:text-3xl" />
                    <Ring value={attendance.percentage} />
                    {estimatedHours > 0 && (
                        <div className="flex max-w-xs flex-col gap-2">
                            <Rise delay={1.8} className="text-xl text-white/80">
                                Isso dá umas{' '}
                                <strong className="font-black text-white">
                                    {number(estimatedHours)}{' '}
                                    {estimatedHours === 1 ? 'hora' : 'horas'}
                                </strong>{' '}
                                em sala.
                            </Rise>
                            {hoursPercentile != null && (
                                <Rise delay={2.1} className="text-base font-medium text-white/80">
                                    Você ficou mais tempo que{' '}
                                    <strong className="font-black text-white">
                                        {hoursPercentile}%
                                    </strong>{' '}
                                    dos alunos do seu semestre.
                                </Rise>
                            )}
                        </div>
                    )}
                </div>
                <Rise
                    delay={2.2}
                    className="flex items-start gap-2 rounded-2xl bg-white/10 p-3 text-left text-sm text-white/80"
                >
                    <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
                    <span>Frequência estimada com base nas turmas que registraram presença.</span>
                </Rise>
            </Page>
        </div>
    );
}

function Ring({ value }: { value: number }) {
    return (
        <Pop delay={0.5} className="relative size-52 shrink-0 wrapped-short:size-32">
            <svg viewBox="0 0 100 100" className="size-full -rotate-90">
                <circle
                    cx="50"
                    cy="50"
                    r="42"
                    fill="none"
                    strokeWidth="10"
                    className="stroke-white/20"
                />
                <m.circle
                    cx="50"
                    cy="50"
                    r="42"
                    fill="none"
                    strokeWidth="10"
                    strokeLinecap="round"
                    className="stroke-wrapped-ipe"
                    initial={{ pathLength: 0 }}
                    animate={{ pathLength: value / 100 }}
                    transition={{ duration: 1.6, delay: 0.7, ease: [0.16, 1, 0.3, 1] }}
                />
            </svg>
            <span className="absolute inset-0 flex items-center justify-center text-5xl font-black tracking-tighter">
                <CountUp value={value} delay={0.7} duration={1.6} />%
            </span>
        </Pop>
    );
}

function Clock({ attendance }: { attendance: NonNullable<Wrapped['attendance']> }) {
    const morning = attendance.morning >= attendance.night;
    const Icon = morning ? Sun : Moon;
    return (
        <>
            {morning && (
                <m.div
                    aria-hidden
                    className="pointer-events-none absolute inset-0 wrapped-sun-shade"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 1.4 }}
                />
            )}
            <m.div
                aria-hidden
                className={cn(
                    'absolute -bottom-24 left-1/2 size-80 -translate-x-1/2 rounded-full',
                    morning ? 'bg-wrapped-ipe' : 'bg-wrapped-paper'
                )}
                initial={{ y: 200 }}
                animate={{ y: 0 }}
                transition={{ type: 'spring', bounce: 0.2, visualDuration: 1.4 }}
            />
            {morning ? (
                <m.div
                    aria-hidden
                    className="absolute -bottom-24 left-1/2 size-80 -translate-x-1/2"
                    animate={{ rotate: 360 }}
                    transition={{ duration: 24, repeat: Infinity, ease: 'linear' }}
                >
                    {Array.from({ length: 12 }, (_, index) => (
                        <span
                            key={index}
                            className="absolute top-1/2 left-1/2 h-2 w-full origin-left rounded-full bg-linear-to-r from-transparent to-wrapped-ipe/60"
                            style={{ rotate: `${index * 30}deg` }}
                        />
                    ))}
                </m.div>
            ) : (
                <div aria-hidden className="absolute inset-0">
                    {[
                        'top-28 left-10',
                        'top-1/3 right-12',
                        'top-1/2 left-1/3',
                        'top-40 right-1/3',
                        'top-2/5 left-16'
                    ].map((position, index) => (
                        <m.span
                            key={position}
                            className={cn(
                                'absolute size-1.5 rounded-full bg-wrapped-paper',
                                position
                            )}
                            initial={{ opacity: 0 }}
                            animate={{ opacity: [0, 1, 0.4, 1] }}
                            transition={{ duration: 3, repeat: Infinity, delay: index * 0.4 }}
                        />
                    ))}
                </div>
            )}
            <Minhocao
                className={cn(
                    'inset-x-0 bottom-0 h-40',
                    morning ? 'text-wrapped-ink/70' : 'text-wrapped-concrete'
                )}
                delay={0.8}
            />
            <Page className="justify-start gap-4 pt-28">
                <Pop delay={0.3}>
                    <Icon className="size-14" />
                </Pop>
                <Title text="Você teve" delay={0.4} />
                <p className="text-9xl leading-none font-black tracking-tighter">
                    <CountUp value={morning ? attendance.morning : attendance.night} delay={0.6} />
                </p>
                <Rise
                    delay={1}
                    className="text-4xl leading-none font-black tracking-tighter text-balance"
                >
                    {morning ? 'aulas às 8h.' : 'aulas depois das 18h. A noite é sua.'}
                </Rise>
                <Rise delay={1.8} className="text-lg font-medium opacity-85">
                    {morning
                        ? 'O café da manhã virou lanche de intervalo.'
                        : 'Enquanto o campus esvazia, você segue firme.'}
                </Rise>
            </Page>
        </>
    );
}

function Weekday({ attendance }: { attendance: NonNullable<Wrapped['attendance']> }) {
    const toughest = attendance.toughestWeekdays;
    const both = toughest.length > 1;
    const max = Math.max(...attendance.weekdays.map((day) => day.absences), 1);
    const absences = attendance.weekdays.find((day) => day.weekday === toughest[0])?.absences ?? 0;
    return (
        <>
            <CalendarGrid highlightWeekdays={toughest} />
            <Page>
                <Title
                    text={
                        both
                            ? 'Os dias mais difíceis de sair de casa:'
                            : 'O dia mais difícil de sair de casa:'
                    }
                    className="text-3xl"
                />
                <Paper
                    delay={0.7}
                    rotate={-3}
                    tapes="corner"
                    className="w-fit"
                    paperClassName="bg-wrapped-red px-4 py-2 text-4xl font-black tracking-tighter text-white"
                >
                    {toughest.map((weekday) => WEEKDAYS[weekday]).join(' e ')}
                </Paper>
                <div className="flex h-56 items-end gap-2 pt-6" aria-hidden>
                    {attendance.weekdays.map((day, index) => (
                        <div
                            key={day.weekday}
                            className="flex h-full flex-1 flex-col items-center justify-end gap-2"
                        >
                            {/* a barra mede só a área própria, sem contar o número e o rótulo */}
                            <div className="flex w-full flex-1 flex-col justify-end">
                                <div
                                    className="relative w-full"
                                    style={{
                                        height: `${Math.max(4, (day.absences / max) * 100)}%`
                                    }}
                                >
                                    <Rise
                                        delay={1.4 + index * 0.08}
                                        className="absolute inset-x-0 -top-6 text-center text-sm font-black"
                                    >
                                        {day.absences}
                                    </Rise>
                                    <m.div
                                        className={cn(
                                            'h-full w-full origin-bottom wrapped-torn',
                                            toughest.includes(day.weekday)
                                                ? 'bg-wrapped-red'
                                                : 'bg-wrapped-ink/15'
                                        )}
                                        initial={{ scaleY: 0 }}
                                        animate={{ scaleY: 1 }}
                                        transition={{
                                            type: 'spring',
                                            bounce: 0.35,
                                            visualDuration: 0.7,
                                            delay: 1.1 + index * 0.08
                                        }}
                                    />
                                </div>
                            </div>
                            <span className="text-xs font-bold uppercase">
                                {WEEKDAYS_SHORT[day.weekday]}
                            </span>
                        </div>
                    ))}
                </div>
                <Rise delay={2} className="text-xl font-medium">
                    {plural(absences, 'falta registrada', 'faltas registradas')}{' '}
                    {both ? 'em cada um desses dias' : 'só nesse dia'}. A cama venceu algumas vezes.
                </Rise>
            </Page>
        </>
    );
}

// etiquetas de papel com o código da matéria
const LABELS = ['bg-wrapped-paper', 'bg-wrapped-ipe', 'bg-wrapped-stone'];

function RankedList<T>({
    items,
    delay,
    keyOf,
    render
}: {
    items: T[];
    delay: number;
    keyOf: (item: T) => string;
    render: (item: T, index: number) => React.ReactNode;
}) {
    return (
        <ol className="flex flex-col gap-4">
            {items.map((item, index) => (
                <m.li
                    key={keyOf(item)}
                    className="flex items-center gap-4"
                    initial={{ opacity: 0, x: 120 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{
                        type: 'spring',
                        bounce: 0.3,
                        visualDuration: 0.6,
                        delay: delay + index * 0.3
                    }}
                >
                    <span className="w-8 shrink-0 text-center text-6xl leading-none font-black tracking-tighter">
                        {index + 1}
                    </span>
                    {render(item, index)}
                </m.li>
            ))}
        </ol>
    );
}

function SubjectLabel({ subject, index }: { subject: WrappedSubject; index: number }) {
    const parts = /^([A-Z]+)(\d+)$/i.exec(subject.code);
    return (
        <span className="relative shrink-0 drop-shadow-lg">
            <span
                className={cn(
                    'flex size-20 flex-col items-center justify-center wrapped-crumpled px-1 pt-1 text-center font-wrapped-note text-base leading-none font-bold text-wrapped-ink wrapped-torn sm:size-22',
                    LABELS[index % LABELS.length]
                )}
                data-paper-crease={index % 3}
            >
                {parts ? (
                    <>
                        <span className="max-w-full -rotate-3 text-3xl/7 wrap-anywhere">
                            {parts[1]}
                        </span>
                        <span className="max-w-full rotate-2 text-2xl/5 wrap-anywhere">
                            {parts[2]}
                        </span>
                    </>
                ) : (
                    <span className="max-w-full wrap-anywhere">{subject.code}</span>
                )}
            </span>
            <Tape className="-top-2 left-3 w-11 -rotate-6" delay={1.4 + index * 0.3} />
        </span>
    );
}

function LeastLoved({
    subjects,
    backdropCards
}: {
    subjects: WrappedSubject[];
    backdropCards: BackdropSubjectCard[];
}) {
    return (
        <>
            <SubjectCardsBackdrop items={backdropCards} />
            <Page>
                <Title text="As matérias que você menos gostou de ir" />
                <RankedList
                    items={subjects}
                    delay={1.2}
                    keyOf={(subject) => subject.id}
                    render={(subject, index) => (
                        <>
                            <SubjectLabel subject={subject} index={index} />
                            <span className="flex min-w-0 flex-col">
                                <span className="line-clamp-2 text-lg leading-tight font-black">
                                    {subject.name}
                                </span>
                                <span className="text-sm text-white/80">
                                    {plural(subject.absences, 'falta', 'faltas')} e{' '}
                                    {plural(subject.presences, 'presença', 'presenças')}
                                </span>
                            </span>
                        </>
                    )}
                />
                <Rise delay={2.6} className="text-lg font-medium text-white/80">
                    Relaxa, o Followw não conta pra ninguém.
                </Rise>
            </Page>
        </>
    );
}

function Perfect({ attendance }: { attendance: NonNullable<Wrapped['attendance']> }) {
    const { absences, lessons } = attendance;
    return (
        <>
            <Confetti />
            <Page className="items-center text-center">
                <Pop
                    delay={0.3}
                    className="relative text-9xl leading-none font-black tracking-tighter"
                >
                    {absences}
                    <Scribble
                        shape="circle"
                        className="-inset-x-10 -inset-y-4 text-wrapped-earth"
                        delay={0.9}
                    />
                </Pop>
                <Title
                    text={
                        absences === 1
                            ? 'falta registrada no ano inteiro.'
                            : 'faltas registradas no ano inteiro.'
                    }
                    delay={0.7}
                    className="text-5xl"
                />
                <Rise delay={1.4} className="max-w-xs text-xl font-medium">
                    {absences === 0
                        ? `Em ${plural(lessons, 'aula registrada', 'aulas registradas')}, nenhuma falta registrada. Lendário.`
                        : `Em ${plural(lessons, 'aula registrada', 'aulas registradas')}, foram só ${plural(absences, 'falta registrada', 'faltas registradas')}. Presença exemplar.`}
                </Rise>
            </Page>
        </>
    );
}

function MostLoved({ subject }: { subject: WrappedSubject }) {
    const percentage = Math.round((1 - subject.absenceRate) * 100);
    return (
        <>
            <FloatingHearts />
            <m.div
                aria-hidden
                className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2"
                initial={{ scale: 0, opacity: 0 }}
                animate={{ scale: [1, 1.12, 1, 1.08, 1], opacity: 1 }}
                transition={{
                    opacity: { duration: 0.4, delay: 0.3 },
                    scale: { duration: 1.2, repeat: Infinity, repeatDelay: 0.6, delay: 0.8 }
                }}
            >
                <Heart className="absolute inset-0 size-96 translate-y-4 fill-wrapped-black/30 text-transparent blur-lg" />
                <Heart className="relative size-96 fill-wrapped-red/40 text-transparent" />
            </m.div>
            <Page>
                <Title text="E a que você nunca deixou na mão:" className="text-3xl" />
                <Paper
                    delay={1}
                    rotate={-2}
                    paperClassName="px-5 py-4 text-4xl leading-none font-black tracking-tighter text-balance"
                >
                    {subject.name}
                </Paper>
                <Rise delay={1.6} className="flex flex-wrap gap-2 text-lg font-bold">
                    <span className="rounded-full bg-wrapped-ink px-4 py-1 text-white">
                        {plural(subject.presences, 'presença', 'presenças')}
                    </span>
                    <span className="rounded-full bg-wrapped-paper px-4 py-1 text-wrapped-ink">
                        {percentage}% de frequência
                    </span>
                </Rise>
            </Page>
        </>
    );
}

function People({
    people,
    detail
}: {
    people: WrappedPerson[];
    detail: (person: WrappedPerson) => string;
}) {
    return (
        <RankedList
            items={people}
            delay={1}
            keyOf={(person) => person.key}
            render={(person, index) => (
                <>
                    <span className="relative shrink-0">
                        <Portrait
                            name={person.name}
                            photo={person.photo}
                            className={cn(
                                'aspect-3/4 w-16 border-4 border-wrapped-paper text-lg shadow-lg',
                                index % 2 ? 'rotate-3' : '-rotate-3'
                            )}
                        />
                        <Tape className="-top-2 left-3 w-10 rotate-6" delay={1.3 + index * 0.3} />
                    </span>
                    <span className="flex min-w-0 flex-col">
                        <span className="line-clamp-2 text-lg leading-tight font-black">
                            {person.name}
                        </span>
                        <span className="line-clamp-2 text-sm leading-tight opacity-80">
                            {detail(person)}
                        </span>
                    </span>
                </>
            )}
        />
    );
}

function Professors({ professors }: { professors: WrappedPerson[] }) {
    return (
        <>
            <ChalkboardBackdrop />
            <Page>
                <Title text="Seus professores do ano" />
                <People
                    people={professors}
                    detail={(person) =>
                        person.hours > 0
                            ? `${plural(person.hours, 'presença', 'presenças')} nas aulas · ${person.subjects.join(', ')}`
                            : person.subjects.join(', ')
                    }
                />
            </Page>
        </>
    );
}

const CLASSMATES_TOP = 5;

function Intro({ wrapped }: { wrapped: Wrapped }) {
    const classmates = wrapped.classmates?.top.slice(0, CLASSMATES_TOP) ?? [];
    const photos = [
        wrapped.photo,
        ...wrapped.professors.map((p) => p.photo),
        ...classmates.map((p) => p.photo)
    ];
    for (const photo of photos) {
        if (photo) preload(proxiedImage(photo), { as: 'image' });
    }
    return (
        <WrappedOpening year={wrapped.year} firstName={wrapped.firstName}>
            {wrapped.partialMembers && (
                <p className="text-sm text-balance">
                    O SIGAA não carregou todos os participantes. As estatísticas de colegas e
                    professores podem estar incompletas.
                </p>
            )}
        </WrappedOpening>
    );
}

function ClassmatesBackdrop() {
    return (
        <>
            <div
                aria-hidden
                className="pointer-events-none absolute inset-0 wrapped-classmates-light"
            />
            <div
                aria-hidden
                className="pointer-events-none absolute inset-0 wrapped-grain opacity-35"
            />
        </>
    );
}

function ClassmatesCount({
    total,
    name,
    photo
}: {
    total: number;
    name: string;
    photo: string | null;
}) {
    return (
        <>
            <ClassmatesBackdrop />
            <Page className="gap-6">
                <Pop delay={0.1} rotate={-12} className="w-fit">
                    <Portrait
                        name={name}
                        photo={photo}
                        className="aspect-3/4 w-28 rounded-2xl bg-white/15 text-3xl ring-4 ring-white"
                    />
                </Pop>
                <Title text="Este ano, você dividiu sala com" className="text-4xl" />
                {/* até 390px fica sempre embaixo, senão a contagem o faz pular de linha */}
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-2 max-xs:flex-col max-xs:items-start">
                    <span className="text-7xl leading-none font-black tracking-tighter text-wrapped-ipe">
                        <CountUp value={total} delay={0.5} duration={1.8} />
                    </span>
                    <span className="text-2xl leading-none font-black">pessoas</span>
                </div>
                <Rise delay={2.2} className="max-w-xs text-xl leading-tight font-bold">
                    Mas teve gente que foi parceira de verdade…
                </Rise>
            </Page>
        </>
    );
}

function Classmates({ classmates }: { classmates: NonNullable<Wrapped['classmates']> }) {
    return (
        <>
            <ClassmatesBackdrop />
            <Page className="gap-5">
                <Title text="Seus parceiros de turma" className="text-4xl" />
                <ol className="flex flex-col gap-2">
                    {classmates.top.slice(0, CLASSMATES_TOP).map((person, index) => (
                        <m.li
                            key={person.key}
                            className="flex items-center gap-3"
                            initial={{ opacity: 0, x: 80 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={{
                                type: 'spring',
                                bounce: 0.3,
                                visualDuration: 0.5,
                                delay: 0.5 + index * 0.15
                            }}
                        >
                            <span className="w-7 shrink-0 text-center text-3xl font-black tracking-tighter text-wrapped-ipe tabular-nums">
                                {index + 1}
                            </span>
                            <span className="flex min-w-0 flex-1 items-center gap-4 overflow-hidden rounded-2xl bg-white/8 pr-4 ring-1 ring-white/15 backdrop-blur-sm">
                                <Portrait
                                    name={person.name}
                                    photo={person.photo}
                                    className="aspect-3/4 w-18 rounded-2xl bg-white/15 text-xl"
                                />
                                <span className="flex min-w-0 flex-col">
                                    <span className="truncate text-lg leading-tight font-black">
                                        {classmateName(person.name)}
                                    </span>
                                    <span className="text-base text-white/70">
                                        {plural(person.classrooms, 'turma', 'turmas')} em comum
                                    </span>
                                </span>
                            </span>
                        </m.li>
                    ))}
                </ol>
            </Page>
        </>
    );
}

const GRADE_COLORS: Record<string, string> = {
    SS: 'bg-wrapped-tape',
    MS: 'bg-wrapped-mint',
    MM: 'bg-wrapped-ipe',
    MI: 'bg-wrapped-earth',
    II: 'bg-wrapped-lilac',
    SR: 'bg-wrapped-stone'
};

const GRADES_BEST_MAX = 4;

function Grades({
    grades,
    ssPercentile
}: {
    grades: NonNullable<Wrapped['grades']>;
    ssPercentile?: number | null;
}) {
    const max = Math.max(...grades.counts.map((item) => item.count));
    const [top] = grades.counts;
    const hasSs = grades.counts.some((item) => item.grade === 'SS');
    return (
        <>
            <Page>
                <span className="relative w-fit">
                    <Title text="E as menções?" className="text-5xl" />
                    <Scribble
                        shape="underline"
                        className="inset-x-0 -bottom-3 h-4 w-full text-wrapped-ipe"
                        delay={0.8}
                    />
                </span>
                <ul className="flex flex-col gap-3">
                    {grades.counts.map((item, index) => (
                        <li key={item.grade} className="flex items-center gap-3">
                            <span className="w-10 text-xl font-black">{item.grade}</span>
                            <m.div
                                className={cn(
                                    'h-10 origin-left wrapped-tape',
                                    GRADE_COLORS[item.grade]
                                )}
                                style={{ width: `${Math.max(12, (item.count / max) * 80)}%` }}
                                initial={{ scaleX: 0 }}
                                animate={{ scaleX: 1 }}
                                transition={{
                                    type: 'spring',
                                    bounce: 0.3,
                                    visualDuration: 0.8,
                                    delay: 0.8 + index * 0.15
                                }}
                            />
                            <Rise delay={1.2 + index * 0.15} className="text-xl font-black">
                                <CountUp
                                    value={item.count}
                                    delay={1.2 + index * 0.15}
                                    duration={1}
                                />
                            </Rise>
                        </li>
                    ))}
                </ul>
                <Rise delay={1.8} className="flex flex-col gap-3">
                    <span className="text-lg font-bold">
                        {top.grade === 'SS'
                            ? 'Você fechou com SS em:'
                            : `Sua melhor menção, ${top.grade}, veio em:`}
                    </span>
                    <ul className="flex flex-wrap gap-2">
                        {grades.best.slice(0, GRADES_BEST_MAX).map((name) => (
                            <li
                                key={name}
                                title={name}
                                className="max-w-full truncate rounded-full bg-wrapped-paper px-3 py-1 text-sm font-black text-wrapped-ink"
                            >
                                {name}
                            </li>
                        ))}
                        {grades.best.length > GRADES_BEST_MAX && (
                            <li className="rounded-full bg-white/10 px-3 py-1 text-sm font-bold text-white/80">
                                {grades.best.length - GRADES_BEST_MAX === 1
                                    ? 'e outra turma'
                                    : `e outras ${grades.best.length - GRADES_BEST_MAX} turmas`}
                            </li>
                        )}
                    </ul>
                </Rise>
                {hasSs && ssPercentile != null && (
                    <Rise delay={2.1} className="max-w-xs text-base font-medium text-white/85">
                        Mais <strong className="font-black text-white">SS</strong> do que{' '}
                        <strong className="font-black text-white">{ssPercentile}%</strong> dos
                        alunos do seu curso.
                    </Rise>
                )}
                {grades.pending > 0 && (
                    <Rise
                        delay={2.4}
                        className="flex items-start gap-2 rounded-2xl bg-white/10 p-3 text-sm text-white/80"
                    >
                        <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
                        <span>
                            {plural(grades.pending, 'turma está', 'turmas estão')} sem menção:
                            alguns professores podem não ter lançado ainda.
                        </span>
                    </Rise>
                )}
            </Page>
        </>
    );
}

function Summary({
    wrapped,
    persona,
    restart
}: {
    wrapped: Wrapped;
    persona?: Wrapped['persona'];
    restart: () => void;
}) {
    const stats = wrappedStats(wrapped);
    const columns = wrappedColumns(wrapped);
    const courseLabel = wrappedCourseLabel(wrapped);

    return (
        <>
            <div aria-hidden className="absolute inset-0 wrapped-grain opacity-40" />
            <div
                aria-hidden
                className="absolute -top-40 left-1/2 h-80 w-full -translate-x-1/2 rounded-full bg-wrapped-blue/30 blur-3xl"
            />
            <div
                aria-hidden
                className="absolute -bottom-40 left-1/2 h-80 w-full -translate-x-1/2 rounded-full bg-wrapped-tape/25 blur-3xl"
            />
            <Page className="justify-start gap-6 pt-20 pb-8">
                <div className="flex flex-1 flex-col justify-center">
                    <Paper rotate={-1} paperClassName="flex flex-col gap-4 p-5">
                        <div className="flex items-center gap-4">
                            <Portrait
                                name={wrapped.firstName}
                                photo={wrapped.photo}
                                className="aspect-3/4 w-20 -rotate-3 border-4 border-white text-2xl shadow-xl"
                            />
                            <div className="flex min-w-0 flex-col">
                                <span className="text-xs font-black tracking-widest uppercase">
                                    Wrapped {wrapped.year}
                                </span>
                                <span className="text-3xl leading-none font-black tracking-tighter">
                                    {wrapped.firstName}
                                </span>
                                {courseLabel && (
                                    <span className="line-clamp-1 text-sm font-medium">
                                        {courseLabel}
                                    </span>
                                )}
                            </div>
                        </div>
                        {columns.length > 0 && (
                            <div className="grid grid-cols-2 gap-3">
                                {columns.map((column) => (
                                    <div key={column.title} className="flex min-w-0 flex-col gap-1">
                                        <span className="text-xs font-bold opacity-70">
                                            {column.title}
                                        </span>
                                        <ol className="flex flex-col text-sm font-black">
                                            {column.items.map((item, index) => (
                                                <li key={item.key} className="line-clamp-1">
                                                    {index + 1} {item.label}
                                                </li>
                                            ))}
                                        </ol>
                                    </div>
                                ))}
                            </div>
                        )}
                        <dl className="grid grid-cols-2 gap-3">
                            {stats.map((stat) => (
                                <div key={stat.label} className="flex flex-col">
                                    <dt className="text-xs font-bold opacity-70">{stat.label}</dt>
                                    <dd className="text-2xl font-black tracking-tighter">
                                        {stat.value}
                                    </dd>
                                </div>
                            ))}
                        </dl>
                        <div className="flex items-center justify-between gap-3 rounded-2xl bg-wrapped-ink px-4 py-2 text-white">
                            <div className="flex min-w-0 flex-col gap-1">
                                <span className="text-xs font-bold">Personalidade</span>
                                <span className="text-lg leading-tight font-black">
                                    {persona?.title ?? 'Não definida'}
                                </span>
                            </div>
                            {persona && (
                                <PersonaIcon
                                    persona={persona.key}
                                    ink="white"
                                    className="size-14 shrink-0"
                                />
                            )}
                        </div>
                    </Paper>
                </div>
                <Rise delay={0.6}>
                    <ShareActions wrapped={wrapped} persona={persona} restart={restart} />
                </Rise>
            </Page>
        </>
    );
}

type ShareState = 'idle' | 'busy' | 'failed';

function ShareActions({
    wrapped,
    persona,
    restart
}: {
    wrapped: Wrapped;
    persona?: Wrapped['persona'];
    restart: () => void;
}) {
    const [state, setState] = useState<ShareState>('idle');
    const filename = `wrapped-${wrapped.year}-resumo.png`;

    const run = async (action: (blob: Blob) => Promise<void>) => {
        setState('busy');
        try {
            await action(await createWrappedPng(wrapped, persona));
            setState('idle');
        } catch {
            setState('failed');
        }
    };

    const share = (blob: Blob) => shareImage(blob, filename, `Meu Followw Wrapped ${wrapped.year}`);

    const busy = state === 'busy';
    return (
        <div className="flex flex-col gap-3">
            {/* oxlint-disable-next-line followw/no-raw-ui-element -- botão estilizado do tema próprio do Wrapped */}
            <button
                type="button"
                onClick={() => void run(share)}
                disabled={busy}
                className="flex items-center justify-center gap-2 rounded-full bg-white px-5 py-3 font-bold text-wrapped-ink transition hover:bg-white/90 focus-visible:focus-ring disabled:opacity-70"
            >
                {busy ? <Loader2 className="size-4 animate-spin" /> : <Share2 className="size-4" />}
                {busy ? 'Gerando imagem…' : 'Compartilhar imagem'}
            </button>
            <div className="flex gap-3">
                {/* oxlint-disable-next-line followw/no-raw-ui-element -- botão estilizado do tema próprio do Wrapped */}
                <button
                    type="button"
                    onClick={() => void run(async (blob) => saveFile(blob, filename))}
                    disabled={busy}
                    className="flex flex-1 items-center justify-center gap-2 rounded-full bg-white/15 px-4 py-3 font-bold whitespace-nowrap transition hover:bg-white/25 focus-visible:focus-ring disabled:opacity-70"
                >
                    <Download className="size-4" />
                    Baixar
                </button>
                {/* oxlint-disable-next-line followw/no-raw-ui-element -- botão estilizado do tema próprio do Wrapped */}
                <button
                    type="button"
                    onClick={restart}
                    className="flex flex-1 items-center justify-center gap-2 rounded-full bg-white/15 px-4 py-3 font-bold whitespace-nowrap transition hover:bg-white/25 focus-visible:focus-ring"
                >
                    <RotateCcw className="size-4" />
                    Ver de novo
                </button>
            </div>
            {state === 'failed' && (
                <p role="alert" className="text-center text-sm text-white/80">
                    Não foi possível gerar a imagem. Tente de novo.
                </p>
            )}

            <p className="mt-2 text-center text-sm text-white">
                Marque a gente no Instagram:{' '}
                <a
                    href={FOLLOWW_INSTAGRAM_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-white underline underline-offset-2 transition hover:text-white/90 focus-visible:focus-ring"
                >
                    @followwunb
                </a>
                !
            </p>
        </div>
    );
}

function Empty({ wrapped }: { wrapped: Wrapped }) {
    return (
        <>
            <CampusPhoto
                src={ICC_CORRIDOR}
                className="-top-4 -left-16 h-64 w-3/5 -rotate-6"
                opacity={0.3}
            />
            <Page className="items-center text-center">
                <Paper rotate={-4} paperClassName="p-6">
                    <FollowwLogo className="size-16" />
                </Paper>
                <Title
                    text={`Ainda não encontramos turmas de ${wrapped.year}.`}
                    className="text-3xl"
                />
                <Rise delay={1} className="max-w-xs text-lg text-white/80">
                    Assim que suas turmas aparecerem no SIGAA, seu Wrapped fica pronto por aqui.
                </Rise>
                <Rise delay={1.4}>
                    <Link
                        to="/"
                        className="rounded-full bg-white px-6 py-3 font-bold text-wrapped-ink focus-visible:focus-ring"
                    >
                        Voltar ao Followw
                    </Link>
                </Rise>
            </Page>
        </>
    );
}

/** Sequência de histórias do Wrapped, pulando as que não têm dado para contar. */
const MIN_CLOCK_LESSONS = 20;
const MIN_TOUGHEST_DAY_ABSENCES = 5;
const MAX_PERFECT_ABSENCES = 10;

/** O dia mais difícil só vale contar quando se destaca dos outros dias com aula. */
function toughestDayStandsOut(
    attendance: Wrapped['attendance']
): attendance is NonNullable<Wrapped['attendance']> {
    const days = attendance?.weekdays.filter((day) => day.presences + day.absences > 0) ?? [];
    const toughest = days.find((day) => day.weekday === attendance?.toughestWeekdays[0]);
    return (
        !!toughest &&
        toughest.absences >= MIN_TOUGHEST_DAY_ABSENCES &&
        days.some((day) => day.absences !== toughest.absences)
    );
}

function backdropSubjectCards(
    wrapped: Wrapped,
    classrooms?: readonly Classroom[]
): BackdropSubjectCard[] {
    if (classrooms?.length) {
        return classrooms.map((classroom) => ({
            key: classroom.id,
            name: classroom.subject.name,
            schedule: describeSchedule(classroom.schedule),
            room: classroom.room ?? null
        }));
    }
    const seen = new Set<string>();
    const names = [
        ...wrapped.leastLoved.map((s) => s.name),
        ...(wrapped.mostLoved ? [wrapped.mostLoved.name] : []),
        ...wrapped.professors.flatMap((p) => p.subjects),
        ...(wrapped.grades?.best ?? [])
    ].filter((name) => {
        if (seen.has(name)) return false;
        seen.add(name);
        return true;
    });
    return names.map((name, index) => ({ key: `${index}:${name}`, name }));
}

export function buildStories(
    wrapped: Wrapped,
    {
        selected,
        onSelect,
        yearClassrooms,
        claimedBadge = wrapped.claimedBadge,
        onBadgeClaimed = () => {}
    }: {
        selected?: PersonaKey;
        onSelect?: (key: PersonaKey) => void;
        yearClassrooms?: readonly Classroom[];
        /** Emblema resgatado nesta visita: o story segue até fechar o Wrapped. */
        claimedBadge?: OwnedBadge;
        onBadgeClaimed?: (badge: OwnedBadge) => void;
    } = {}
): Story[] {
    const chosenKey = claimedBadge?.key ?? selected;
    const claimedPersona = PERSONAS.find((key) => key === claimedBadge?.key);
    const persona = claimedPersona
        ? previewPersona(claimedPersona)
        : wrapped.unlockedPersonas.find((card) => card.key === chosenKey);
    const selectBadge = (key: string) => {
        const match = wrapped.unlockedPersonas.find((card) => card.key === key);
        if (match) onSelect?.(match.key);
    };
    const { attendance, subjects } = wrapped;
    const backdropCards = backdropSubjectCards(wrapped, yearClassrooms);
    const file = (slug: string) => `wrapped-${wrapped.year}-${slug}`;
    const stories: (Story | false | null)[] = [
        {
            id: 'intro',
            file: file('abertura'),
            shareAfter: 2.4,
            shareDisabled: true,
            label: `Seu ${wrapped.year} na UnB`,
            className: 'bg-wrapped-cover text-white',
            render: () => <Intro wrapped={wrapped} />
        },
        wrapped.campusYear != null && {
            id: 'campus-year',
            file: file('ano-na-unb'),
            shareAfter: 2.6,
            label: `Seu ${wrapped.campusYear}º ano na UnB`,
            light: true,
            className: 'bg-wrapped-yellow text-wrapped-ink',
            render: () => <CampusYear year={wrapped.year} campusYear={wrapped.campusYear!} />
        },
        subjects.count > 0 &&
            (wrapped.integralization ?? 0) >= 100 && {
                id: 'graduated',
                file: file('formatura'),
                shareAfter: 2.8,
                label: 'Você se formou!',
                className: 'bg-wrapped-obsidian text-white',
                render: () => <Graduated wrapped={wrapped} />
            }
    ];
    if (subjects.count === 0) {
        stories.push({
            id: 'empty',
            file: file('sem-turmas'),
            label: 'Sem turmas no ano',
            className: 'bg-wrapped-concrete text-white',
            render: () => <Empty wrapped={wrapped} />
        });
        return stories.filter((story) => !!story);
    }

    stories.push(
        {
            id: 'subjects',
            file: file('materias'),
            shareAfter: 3,
            label: 'Matérias do ano',
            className: 'bg-wrapped-sky text-white',
            render: () => <Subjects wrapped={wrapped} />
        },
        wrapped.courseProgress && {
            id: 'course',
            file: file('progresso-no-curso'),
            shareAfter: 3,
            label: 'Progresso no curso',
            light: true,
            className: 'bg-wrapped-mint text-wrapped-ink',
            render: () => (
                <Course
                    course={wrapped.courseProgress!}
                    percentile={wrapped.comparisons?.integralizationPercentile}
                />
            )
        },
        attendance && {
            id: 'attendance',
            file: file('presenca'),
            shareAfter: 3,
            label: 'Presença',
            className: 'bg-wrapped-teal text-white',
            render: () => (
                <Attendance
                    attendance={attendance}
                    subjectsHours={subjects.hours}
                    hoursPercentile={wrapped.comparisons?.attendanceHoursPercentile}
                />
            )
        },
        attendance &&
            Math.max(attendance.morning, attendance.night) >= MIN_CLOCK_LESSONS && {
                id: 'clock',
                file: file('horario'),
                shareAfter: 2.4,
                label: attendance.morning >= attendance.night ? 'Aulas cedo' : 'Aulas à noite',
                className:
                    attendance.morning >= attendance.night
                        ? 'bg-wrapped-sky text-white'
                        : 'bg-wrapped-ink text-white',
                render: () => <Clock attendance={attendance} />
            },
        toughestDayStandsOut(attendance) && {
            id: 'weekday',
            file: file('dia-mais-dificil'),
            shareAfter: 2.6,
            label: 'Dia mais difícil',
            light: true,
            className: 'bg-wrapped-paper text-wrapped-ink',
            render: () => <Weekday attendance={attendance} />
        },
        wrapped.leastLoved.length > 0 && {
            id: 'least-loved',
            file: file('menos-queridas'),
            shareAfter: 3.2,
            label: 'Matérias que você menos gostou de ir',
            className: 'bg-wrapped-wine text-white',
            render: () => <LeastLoved subjects={wrapped.leastLoved} backdropCards={backdropCards} />
        },
        // até dez faltas registradas no ano inteiro
        attendance &&
            attendance.absences <= MAX_PERFECT_ABSENCES && {
                id: 'perfect',
                file: file(attendance.absences === 0 ? 'zero-faltas' : 'poucas-faltas'),
                shareAfter: 2,
                label:
                    attendance.absences === 0
                        ? 'Nenhuma falta registrada'
                        : plural(attendance.absences, 'falta registrada', 'faltas registradas'),
                light: true,
                className: 'bg-wrapped-ipe text-wrapped-ink',
                render: () => <Perfect attendance={attendance} />
            },
        wrapped.mostLoved && {
            id: 'most-loved',
            file: file('mais-querida'),
            shareAfter: 2.2,
            label: 'Matéria mais frequentada',
            className: 'bg-wrapped-purple text-white',
            render: () => <MostLoved subject={wrapped.mostLoved!} />
        },
        wrapped.professors.length > 0 && {
            id: 'professors',
            file: file('professores'),
            shareAfter: 2.4,
            label: 'Professores do ano',
            className: 'bg-wrapped-chalkboard text-white',
            render: () => <Professors professors={wrapped.professors} />
        },
        wrapped.grades && {
            id: 'grades',
            file: file('mencoes'),
            shareAfter: 2.4,
            label: 'Menções',
            className: 'bg-wrapped-ink text-white',
            render: () => (
                <Grades grades={wrapped.grades!} ssPercentile={wrapped.comparisons?.ssPercentile} />
            )
        },
        wrapped.classmates && {
            id: 'classmates-count',
            file: file('colegas-total'),
            shareDisabled: true,
            scrollHint: true,
            label: 'Colegas de turma',
            className: 'bg-wrapped-black text-white',
            render: () => (
                <ClassmatesCount
                    total={wrapped.classmates!.total}
                    name={wrapped.firstName}
                    photo={wrapped.photo}
                />
            )
        },
        wrapped.classmates && {
            id: 'classmates',
            file: file('colegas'),
            shareAfter: 2,
            label: 'Parceiros de turma',
            className: 'bg-wrapped-black text-white',
            render: () => <Classmates classmates={wrapped.classmates!} />
        },
        {
            id: 'persona',
            file: file('personalidade'),
            shareAfter: 0,
            label: 'Personalidade acadêmica',
            className: 'bg-wrapped-black text-white',
            render: ({ setShareAllowed }) => (
                <Page className="items-center gap-9 px-0 pt-16 pb-28 text-center">
                    <PersonaDeck
                        unlocked={wrapped.unlockedPersonas}
                        selected={persona?.key ?? wrapped.persona.key}
                        year={wrapped.year}
                        onShareAllowedChange={setShareAllowed}
                    />
                </Page>
            )
        },
        (claimedBadge || (!wrapped.badgeClaimed && wrapped.badges.length > 0)) && {
            id: 'badges',
            file: file('emblema'),
            label: 'Emblema',
            className: 'bg-wrapped-black text-white',
            render: () => (
                <Page className="pt-16 pb-10">
                    <BadgePicker
                        badges={wrapped.badges}
                        year={wrapped.year}
                        claimed={claimedBadge}
                        onSelect={selectBadge}
                        onClaimed={onBadgeClaimed}
                    />
                </Page>
            )
        },
        {
            id: 'summary',
            file: file('resumo'),
            label: 'Resumo',
            className: 'bg-wrapped-black text-white',
            render: ({ restart }) => (
                <Summary wrapped={wrapped} persona={persona} restart={restart} />
            )
        }
    );
    return stories.filter((story) => !!story);
}
