import type { Wrapped, WrappedPerson, WrappedSubject } from '@followw/core/lib/wrapped.ts';

import { Link } from '@tanstack/react-router';
import {
    Download,
    Heart,
    Info,
    Loader2,
    MessageCircle,
    Moon,
    RotateCcw,
    Share2,
    Sun
} from 'lucide-react';
import { m } from 'motion/react';
import { useState } from 'react';

import type { Story } from '#/components/wrapped/WrappedPlayer';

import { FollowwLogo } from '#/components/FollowwLogo';
import {
    Blob,
    Confetti,
    CountPlural,
    CountUp,
    Marquee,
    Pop,
    Portrait,
    Rings,
    Rise,
    Sparkle,
    Stairs,
    Vinyl,
    Words
} from '#/components/wrapped/effects';
import { saveFile } from '#/lib/download';
import { cn } from '#/lib/shadcn';
import { createWrappedPng, shareImage, wrappedColumns, wrappedStats } from '#/lib/wrapped-image';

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

function Intro({ wrapped }: { wrapped: Wrapped }) {
    return (
        <>
            <Stairs
                className="-top-16 -right-24 size-64 rotate-12"
                colors={['bg-wrapped-red', 'bg-wrapped-pink', 'bg-wrapped-orange']}
            />
            <Stairs
                className="-bottom-28 -left-28 size-64 -rotate-12"
                colors={['bg-wrapped-violet', 'bg-wrapped-pink', 'bg-wrapped-blue']}
                offset={-16}
            />
            <Sparkle className="top-1/4 left-8 size-8 text-wrapped-lime" delay={0.8} />
            <Sparkle className="right-10 bottom-1/3 size-5 text-wrapped-yellow" delay={1.2} />
            <Page className="items-center text-center">
                <Pop
                    delay={0.2}
                    className="flex items-center gap-2 rounded-full bg-white/10 px-4 py-2"
                >
                    <FollowwLogo className="size-6" />
                    <span className="text-sm font-bold tracking-widest uppercase">Wrapped</span>
                </Pop>
                <p
                    aria-label={String(wrapped.year)}
                    className="flex text-8xl font-black tracking-tighter sm:text-9xl"
                >
                    {String(wrapped.year)
                        .split('')
                        .map((digit, index, digits) => (
                            <m.span
                                key={digits.slice(0, index + 1).join('')}
                                aria-hidden
                                className="inline-block"
                                initial={{ y: -260, rotate: index % 2 ? 25 : -25, opacity: 0 }}
                                animate={{ y: 0, rotate: 0, opacity: 1 }}
                                transition={{
                                    type: 'spring',
                                    bounce: 0.5,
                                    visualDuration: 0.6,
                                    delay: 0.4 + index * 0.12
                                }}
                            >
                                {digit}
                            </m.span>
                        ))}
                </p>
                <Title text={`Oi, ${wrapped.firstName}.`} delay={1.2} className="text-5xl" />
                <Rise delay={1.8} className="max-w-xs text-lg text-white/75">
                    Seu ano na UnB foi intenso. Bora relembrar como ele foi?
                </Rise>
            </Page>
        </>
    );
}

const CAMPUS_YEARS: [from: number, badge: string, message: string][] = [
    [
        7,
        'Lenda do campus',
        'A UnB já é praticamente sua segunda casa. Poucos conhecem cada canto daqui como você.'
    ],
    [
        5,
        'Veterania raiz',
        'Você já viu calouro virar veterano e prédio mudar de lugar. Experiência é o que não falta.'
    ],
    [4, 'Reta final à vista', 'A formatura já aparece no horizonte. Segura firme que falta pouco.'],
    [3, 'Metade do caminho', 'Você já virou referência pra quem acabou de chegar.'],
    [2, 'Já é de casa', 'O caminho até o RU você já faz de olhos fechados.'],
    [
        1,
        'Ano de calourada',
        'Primeiro ano na UnB: trote, mapa do campus e muita descoberta. Que comece a jornada!'
    ]
];

function CampusYear({ year, campusYear }: { year: number; campusYear: number }) {
    const [, badge, message] = CAMPUS_YEARS.find(([from]) => campusYear >= from)!;
    return (
        <>
            <p
                aria-hidden
                className="absolute -right-6 bottom-24 text-9xl font-black tracking-tighter text-wrapped-ink/10"
            >
                {year}
            </p>
            <Sparkle className="top-28 right-10 size-10 text-wrapped-pink" delay={0.9} />
            <Page>
                <Pop delay={0.2} rotate={-6} className="w-fit">
                    <span className="block rounded-full bg-wrapped-ink px-4 py-1.5 text-sm font-black tracking-widest text-wrapped-yellow uppercase">
                        {badge}
                    </span>
                </Pop>
                <Title text={`${year} foi o seu`} delay={0.5} className="text-4xl" />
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
                <Rise delay={1.5} className="text-4xl font-black tracking-tighter">
                    ano na UnB.
                </Rise>
                <Rise delay={2.1} className="max-w-xs text-lg font-medium">
                    {message}
                </Rise>
            </Page>
        </>
    );
}

const decimal = (value: number) =>
    value.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const percent = (value: number) => `${decimal(value)}%`;

function Course({ course }: { course: NonNullable<Wrapped['courseProgress']> }) {
    const gain = Math.max(0, course.end - course.start);
    return (
        <>
            <Stairs
                className="-right-24 -bottom-20 size-56 -rotate-6"
                colors={['bg-wrapped-lime', 'bg-wrapped-yellow', 'bg-wrapped-cyan']}
            />
            <Sparkle className="top-28 right-10 size-9 text-wrapped-ink" delay={1.4} />
            <Page>
                <Title text="E o seu curso andou" />
                <p className="flex items-baseline gap-1 text-8xl leading-none font-black tracking-tighter">
                    +<CountUp value={gain} delay={0.6} duration={1.6} format={decimal} />
                    <span className="text-5xl">%</span>
                </p>
                <Rise delay={1} className="text-2xl leading-tight font-black">
                    da integralização em um ano.
                </Rise>
                <div className="flex flex-col gap-2">
                    <div className="relative h-6 overflow-hidden rounded-full bg-wrapped-ink/15">
                        <m.div
                            className="absolute inset-y-0 left-0 origin-left rounded-full bg-wrapped-ink"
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
                            className="absolute inset-y-0 origin-left rounded-full bg-white"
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
                        <span>
                            Começo do ano:{' '}
                            <CountUp
                                value={course.start}
                                delay={2.2}
                                duration={1.2}
                                format={percent}
                            />
                        </span>
                        <span>
                            Agora:{' '}
                            <CountUp
                                value={course.end}
                                delay={2.2}
                                duration={1.2}
                                format={percent}
                            />
                        </span>
                    </Rise>
                </div>
                <Rise delay={2.6} className="max-w-xs text-lg font-medium">
                    São <CountUp value={course.hours} delay={2.6} duration={1.2} />h a menos até o
                    diploma
                    {course.projected
                        ? ', contando as matérias que você ainda está cursando.'
                        : '.'}
                </Rise>
            </Page>
        </>
    );
}

function Subjects({ wrapped: { year, subjects } }: { wrapped: Wrapped }) {
    return (
        <>
            <Blob className="-top-24 -left-24 size-80 bg-wrapped-lime/60" />
            <Blob className="-right-24 -bottom-24 size-96 bg-wrapped-pink/70" delay={0.6} />
            <Sparkle className="top-28 right-10 size-10 text-wrapped-yellow" delay={1} />
            <Page>
                <Title text={`Em ${year}, você encarou`} />
                <div className="flex flex-col">
                    <span className="text-9xl leading-none font-black tracking-tighter text-wrapped-lime">
                        <CountUp value={subjects.count} delay={0.6} />
                    </span>
                    <Rise delay={0.9} className="text-5xl font-black tracking-tighter">
                        {subjects.count === 1 ? 'matéria' : 'matérias'}
                    </Rise>
                </div>
                {subjects.hours > 0 && (
                    <Rise delay={1.6} className="text-xl font-medium text-white/85">
                        somando{' '}
                        <strong className="font-black text-white">
                            <CountUp value={subjects.hours} delay={1.6} />h
                        </strong>{' '}
                        de carga horária.
                    </Rise>
                )}
                <div className="flex flex-wrap gap-2">
                    {subjects.semesters.map((semester, index) => (
                        <Pop
                            key={semester}
                            delay={2.2 + index * 0.15}
                            rotate={index % 2 ? 10 : -10}
                            className="rounded-full bg-wrapped-ink px-5 py-2 text-lg font-black text-wrapped-lime"
                        >
                            {semester}
                        </Pop>
                    ))}
                </div>
            </Page>
        </>
    );
}

function Units({ wrapped: { subjects } }: { wrapped: Wrapped }) {
    const names = subjects.units.map((unit) => unit.name);
    const [top] = subjects.units;
    return (
        <Page>
            <Title text="Você circulou por" />
            <p className="flex items-baseline gap-3">
                <span className="text-9xl leading-none font-black tracking-tighter">
                    <CountUp value={names.length} delay={0.4} />
                </span>
                <Rise delay={0.7} className="text-3xl leading-none font-black">
                    departamentos
                </Rise>
            </p>
            <Rise delay={1} className="flex flex-col gap-3">
                <Marquee items={names} itemClassName="bg-wrapped-ink text-wrapped-lime" />
                <Marquee
                    items={names.toReversed()}
                    reverse
                    duration={20}
                    itemClassName="bg-wrapped-pink text-white"
                />
            </Rise>
            <Rise delay={1.8} className="text-xl font-medium">
                <strong className="font-black">{top.name}</strong> foi sua segunda casa:{' '}
                <CountPlural count={top.count} one="turma" many="turmas" delay={1.8} /> por lá.
            </Rise>
        </Page>
    );
}

function Attendance({ attendance }: { attendance: NonNullable<Wrapped['attendance']> }) {
    return (
        <>
            <Blob className="-top-20 -right-28 size-96 bg-wrapped-cyan/50" />
            <Blob className="-bottom-32 -left-20 size-80 bg-wrapped-violet/80" delay={0.5} />
            <Page>
                <Title text="Você marcou" />
                <div className="flex flex-col">
                    <span className="text-9xl leading-none font-black tracking-tighter text-wrapped-cyan">
                        <CountUp value={attendance.presences} delay={0.5} duration={1.8} />
                    </span>
                    <Rise delay={0.8} className="text-5xl font-black tracking-tighter">
                        presenças
                    </Rise>
                </div>
                <div className="flex items-center gap-5">
                    <Ring value={attendance.percentage} />
                    <Rise delay={1.6} className="flex flex-col gap-1 text-lg">
                        <span>de frequência no ano.</span>
                        {attendance.hours > 0 && (
                            <span className="text-white/80">
                                Isso dá umas{' '}
                                <strong className="font-black text-white">
                                    <CountUp value={attendance.hours} delay={1.6} /> horas
                                </strong>{' '}
                                em sala.
                            </span>
                        )}
                    </Rise>
                </div>
            </Page>
        </>
    );
}

function Ring({ value }: { value: number }) {
    return (
        <Pop delay={1.2} className="relative size-32 shrink-0">
            <svg viewBox="0 0 100 100" className="size-full -rotate-90">
                <circle
                    cx="50"
                    cy="50"
                    r="42"
                    fill="none"
                    strokeWidth="12"
                    className="stroke-white/20"
                />
                <m.circle
                    cx="50"
                    cy="50"
                    r="42"
                    fill="none"
                    strokeWidth="12"
                    strokeLinecap="round"
                    className="stroke-wrapped-lime"
                    initial={{ pathLength: 0 }}
                    animate={{ pathLength: value / 100 }}
                    transition={{ duration: 1.6, delay: 1.4, ease: [0.16, 1, 0.3, 1] }}
                />
            </svg>
            <span className="absolute inset-0 flex items-center justify-center text-3xl font-black">
                <CountUp value={value} delay={1.4} duration={1.6} />%
            </span>
        </Pop>
    );
}

function Clock({ attendance }: { attendance: NonNullable<Wrapped['attendance']> }) {
    const morning = attendance.morning >= attendance.night;
    const Icon = morning ? Sun : Moon;
    return (
        <>
            <m.div
                aria-hidden
                className={cn(
                    'absolute -bottom-40 left-1/2 size-96 -translate-x-1/2 rounded-full',
                    morning ? 'bg-wrapped-yellow' : 'bg-wrapped-cream'
                )}
                initial={{ y: 200 }}
                animate={{ y: 0 }}
                transition={{ type: 'spring', bounce: 0.2, visualDuration: 1.4 }}
            />
            {morning ? (
                <m.div
                    aria-hidden
                    className="absolute -bottom-40 left-1/2 size-96 -translate-x-1/2"
                    animate={{ rotate: 360 }}
                    transition={{ duration: 24, repeat: Infinity, ease: 'linear' }}
                >
                    {Array.from({ length: 12 }, (_, index) => (
                        <span
                            key={index}
                            className="absolute top-1/2 left-1/2 h-2 w-full origin-left rounded-full bg-linear-to-r from-transparent to-wrapped-yellow/60"
                            style={{ rotate: `${index * 30}deg` }}
                        />
                    ))}
                </m.div>
            ) : (
                <>
                    <Sparkle className="top-28 left-10 size-6 text-wrapped-cream" delay={0.4} />
                    <Sparkle className="top-1/3 right-12 size-4 text-wrapped-yellow" delay={0.9} />
                    <Sparkle
                        className="right-1/3 bottom-1/2 size-3 text-wrapped-cream"
                        delay={1.3}
                    />
                </>
            )}
            <Page className="justify-start pt-32">
                <Pop delay={0.3}>
                    <Icon className="size-14" />
                </Pop>
                <p className="text-9xl leading-none font-black tracking-tighter">
                    <CountUp value={morning ? attendance.morning : attendance.night} delay={0.5} />
                </p>
                <Title
                    delay={0.9}
                    text={
                        morning
                            ? 'vezes você chegou para a aula das 8h.'
                            : 'aulas depois das 18h. A noite é sua.'
                    }
                />
                <Rise delay={1.8} className="text-lg font-medium opacity-80">
                    {morning
                        ? 'O café da manhã virou lanche de intervalo.'
                        : 'Enquanto o campus esvazia, você segue firme.'}
                </Rise>
            </Page>
        </>
    );
}

function Weekday({ attendance }: { attendance: NonNullable<Wrapped['attendance']> }) {
    const toughest = attendance.toughestWeekday!;
    const max = Math.max(...attendance.weekdays.map((day) => day.absences), 1);
    const absences = attendance.weekdays.find((day) => day.weekday === toughest)?.absences ?? 0;
    return (
        <>
            <Sparkle className="top-28 right-10 size-10 text-wrapped-pink" delay={0.6} />
            <Page>
                <Title text="O dia mais difícil de sair de casa:" className="text-3xl" />
                <Pop delay={0.7} rotate={-4} className="w-fit">
                    <span className="block -rotate-2 rounded-2xl bg-wrapped-pink px-4 py-2 text-4xl font-black tracking-tighter text-white">
                        {WEEKDAYS[toughest]}
                    </span>
                </Pop>
                <div className="flex h-48 items-end gap-2" aria-hidden>
                    {attendance.weekdays.map((day, index) => (
                        <div
                            key={day.weekday}
                            className="flex h-full flex-1 flex-col items-center justify-end gap-2"
                        >
                            <Rise delay={1.4 + index * 0.08} className="text-sm font-black">
                                <CountUp
                                    value={day.absences}
                                    delay={1.4 + index * 0.08}
                                    duration={1}
                                />
                            </Rise>
                            <m.div
                                className={cn(
                                    'w-full origin-bottom rounded-t-xl',
                                    day.weekday === toughest
                                        ? 'bg-wrapped-pink'
                                        : 'bg-wrapped-ink/15'
                                )}
                                style={{ height: `${Math.max(4, (day.absences / max) * 100)}%` }}
                                initial={{ scaleY: 0 }}
                                animate={{ scaleY: 1 }}
                                transition={{
                                    type: 'spring',
                                    bounce: 0.35,
                                    visualDuration: 0.7,
                                    delay: 1.1 + index * 0.08
                                }}
                            />
                            <span className="text-xs font-bold uppercase">
                                {WEEKDAYS_SHORT[day.weekday]}
                            </span>
                        </div>
                    ))}
                </div>
                <Rise delay={2} className="text-xl font-medium">
                    <CountPlural count={absences} one="falta" many="faltas" delay={2} /> só nesse
                    dia. A cama venceu algumas vezes.
                </Rise>
            </Page>
        </>
    );
}

const COVERS = [
    'from-wrapped-yellow to-wrapped-orange',
    'from-wrapped-lime to-wrapped-green',
    'from-wrapped-cyan to-wrapped-blue'
];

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
                    <span className="w-8 shrink-0 text-6xl leading-none font-black tracking-tighter">
                        {index + 1}
                    </span>
                    {render(item, index)}
                </m.li>
            ))}
        </ol>
    );
}

function SubjectCover({ subject, index }: { subject: WrappedSubject; index: number }) {
    return (
        <span
            className={cn(
                'flex size-16 shrink-0 items-end rounded-xl bg-linear-to-br p-1.5 text-xs font-black text-wrapped-ink shadow-lg',
                COVERS[index % COVERS.length]
            )}
        >
            {subject.code}
        </span>
    );
}

function LeastLoved({ subjects }: { subjects: WrappedSubject[] }) {
    return (
        <>
            <Stairs
                className="-right-20 -bottom-20 size-56 -rotate-12"
                colors={['bg-wrapped-green', 'bg-wrapped-lime', 'bg-wrapped-ink']}
            />
            <Page>
                <Title text="As matérias que você menos gostou de ir" />
                <RankedList
                    items={subjects}
                    delay={1.2}
                    keyOf={(subject) => subject.id}
                    render={(subject, index) => (
                        <>
                            <SubjectCover subject={subject} index={index} />
                            <span className="flex min-w-0 flex-col">
                                <span className="line-clamp-2 text-lg leading-tight font-black">
                                    {subject.name}
                                </span>
                                <span className="text-sm text-white/80">
                                    <CountPlural
                                        count={subject.absences}
                                        one="falta"
                                        many="faltas"
                                        delay={1.4 + index * 0.3}
                                    />{' '}
                                    e{' '}
                                    <CountPlural
                                        count={subject.presences}
                                        one="presença"
                                        many="presenças"
                                        delay={1.4 + index * 0.3}
                                    />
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
    return (
        <>
            <Confetti />
            <Page className="items-center text-center">
                <Pop delay={0.3} className="text-9xl leading-none font-black tracking-tighter">
                    0
                </Pop>
                <Title text="faltas no ano inteiro." delay={0.7} className="text-5xl" />
                <Rise delay={1.4} className="max-w-xs text-xl font-medium">
                    Em{' '}
                    <CountPlural
                        count={attendance.lessons}
                        one="aula registrada"
                        many="aulas registradas"
                        delay={1.4}
                    />
                    , você não faltou nenhuma. Lendário.
                </Rise>
            </Page>
        </>
    );
}

function MostLoved({ subject }: { subject: WrappedSubject }) {
    const percentage = Math.round((1 - subject.absenceRate) * 100);
    return (
        <>
            <m.div
                aria-hidden
                className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2"
                initial={{ scale: 0, opacity: 0 }}
                animate={{ scale: [1, 1.18, 1, 1.12, 1], opacity: 1 }}
                transition={{
                    opacity: { duration: 0.4, delay: 0.3 },
                    scale: { duration: 1.2, repeat: Infinity, repeatDelay: 0.6, delay: 0.8 }
                }}
            >
                <Heart className="size-96 fill-wrapped-red/80 text-wrapped-red/80" />
            </m.div>
            <Page>
                <Title text="E a que você nunca deixou na mão:" className="text-3xl" />
                <Rise
                    delay={1}
                    className="text-5xl leading-none font-black tracking-tighter text-balance"
                >
                    {subject.name}
                </Rise>
                <Rise delay={1.6} className="flex flex-wrap gap-2 text-lg font-bold">
                    <span className="rounded-full bg-wrapped-ink px-4 py-1 text-white">
                        <CountPlural
                            count={subject.presences}
                            one="presença"
                            many="presenças"
                            delay={1.6}
                        />
                    </span>
                    <span className="rounded-full bg-white px-4 py-1">
                        <CountUp
                            value={percentage}
                            delay={1.6}
                            duration={1}
                            format={(value) => `${Math.round(value)}%`}
                        />{' '}
                        de frequência
                    </span>
                </Rise>
            </Page>
        </>
    );
}

function Numbers({ wrapped }: { wrapped: Wrapped }) {
    const tiles = numberTiles(wrapped);
    return (
        <Page>
            <Title text="Seu ano em números que ninguém pediu" />
            <div className="grid grid-cols-2 gap-3">
                {tiles.map((tile, index) => (
                    <Pop
                        key={tile.label}
                        delay={0.8 + index * 0.25}
                        rotate={index % 2 ? 8 : -8}
                        className={cn(
                            'flex flex-col justify-between gap-6 rounded-3xl p-4 text-wrapped-ink',
                            tile.className,
                            tiles.length % 2 && index === 0 && 'col-span-2'
                        )}
                    >
                        <span className="text-5xl font-black tracking-tighter">
                            <CountUp value={tile.value} delay={1 + index * 0.25} />
                        </span>
                        <span className="text-sm leading-tight font-bold">{tile.label}</span>
                    </Pop>
                ))}
            </div>
        </Page>
    );
}

const pick = (count: number | undefined, one: string, many: string) => (count === 1 ? one : many);

function numberTiles({ attendance, posts }: Wrapped) {
    const tiles = [
        {
            value: attendance?.longestStreak ?? 0,
            label: pick(
                attendance?.longestStreak,
                'aula sem faltar, seu recorde',
                'aulas seguidas sem faltar, seu recorde'
            ),
            className: 'bg-wrapped-lime'
        },
        {
            value: attendance?.cancelled ?? 0,
            label: pick(
                attendance?.cancelled,
                'aula cancelada que caiu do céu',
                'aulas canceladas que caíram do céu'
            ),
            className: 'bg-wrapped-pink'
        },
        {
            value: posts?.assessments ?? 0,
            label: pick(
                posts?.assessments,
                'avaliação marcada pelas turmas',
                'avaliações marcadas pelas turmas'
            ),
            className: 'bg-wrapped-cyan'
        },
        {
            value: attendance?.absences ?? 0,
            label: pick(attendance?.absences, 'falta, e tudo bem', 'faltas, e tudo bem'),
            className: 'bg-wrapped-yellow'
        }
    ];
    return tiles.filter((tile) => tile.value > 0);
}

function Professors({ professors }: { professors: WrappedPerson[] }) {
    return (
        <>
            <Stairs
                className="-right-24 -bottom-24 size-56 rotate-6"
                colors={['bg-wrapped-blue', 'bg-wrapped-violet', 'bg-wrapped-cyan']}
                steps={6}
            />
            <Page>
                <Title text="Seus professores do ano" />
                <RankedList
                    items={professors}
                    delay={1}
                    keyOf={(person) => person.key}
                    render={(person, index) => (
                        <>
                            <Portrait
                                name={person.name}
                                photo={person.photo}
                                className="aspect-3/4 w-16 rounded-xl text-lg shadow-lg"
                            />
                            <span className="flex min-w-0 flex-col">
                                <span className="line-clamp-2 text-lg leading-tight font-black">
                                    {person.name}
                                </span>
                                <span className="line-clamp-2 text-sm leading-tight opacity-80">
                                    {person.hours > 0 && (
                                        <>
                                            <CountPlural
                                                count={person.hours}
                                                one="presença"
                                                many="presenças"
                                                delay={1.2 + index * 0.3}
                                            />{' '}
                                            nas aulas ·{' '}
                                        </>
                                    )}
                                    {person.subjects.join(', ')}
                                </span>
                            </span>
                        </>
                    )}
                />
            </Page>
        </>
    );
}

function Classmates({
    classmates,
    name,
    photo
}: {
    classmates: NonNullable<Wrapped['classmates']>;
    name: string;
    photo: string | null;
}) {
    return (
        <>
            <Blob className="-top-24 right-0 size-80 bg-wrapped-pink/60" />
            <Page className="gap-5">
                <div className="flex items-center gap-4">
                    <Pop delay={0.1} rotate={-12}>
                        <Portrait
                            name={name}
                            photo={photo}
                            className="size-16 rounded-full text-lg ring-4 ring-white"
                        />
                    </Pop>
                    <Title text="Você dividiu sala com" className="text-3xl" />
                </div>
                <p className="flex items-baseline gap-3">
                    <span className="text-8xl leading-none font-black tracking-tighter text-wrapped-yellow">
                        <CountUp value={classmates.total} delay={0.4} duration={1.8} />
                    </span>
                    <Rise delay={0.7} className="text-2xl leading-none font-black">
                        pessoas
                    </Rise>
                </p>
                <Rise delay={1.2} className="text-lg font-bold">
                    E estes foram seus parceiros de turma:
                </Rise>
                <ul className="grid grid-cols-3 gap-3">
                    {classmates.top.map((person, index) => (
                        <Pop
                            key={person.key}
                            delay={1.6 + index * 0.18}
                            rotate={index % 2 ? 20 : -20}
                            className="flex flex-col items-center gap-1 text-center"
                        >
                            <Portrait
                                name={person.name}
                                photo={person.photo}
                                className="size-20 rounded-full text-xl ring-4 ring-wrapped-yellow"
                            />
                            <span className="line-clamp-1 text-sm font-black">
                                {person.name.split(' ')[0]}
                            </span>
                            <span className="text-xs opacity-80">
                                <CountPlural
                                    count={person.classrooms}
                                    one="turma"
                                    many="turmas"
                                    delay={1.8 + index * 0.18}
                                />
                            </span>
                        </Pop>
                    ))}
                </ul>
            </Page>
        </>
    );
}

function Posts({ posts }: { posts: NonNullable<Wrapped['posts']> }) {
    const stats = [
        { value: posts.materials, label: posts.materials === 1 ? 'material' : 'materiais' },
        { value: posts.news, label: posts.news === 1 ? 'notícia' : 'notícias' },
        { value: posts.assessments, label: posts.assessments === 1 ? 'avaliação' : 'avaliações' }
    ].filter((stat) => stat.value > 0);
    return (
        <>
            {[0, 1, 2, 3].map((index) => (
                <m.div
                    key={index}
                    aria-hidden
                    className="absolute flex h-10 w-16 items-center justify-center gap-1 rounded-2xl rounded-bl-none bg-white/60"
                    style={{ left: `${10 + index * 22}%` }}
                    initial={{ bottom: '-10%', opacity: 0 }}
                    animate={{ bottom: '110%', opacity: [0, 1, 1, 0] }}
                    transition={{
                        duration: 6,
                        repeat: Infinity,
                        delay: index * 1.4,
                        ease: 'easeOut'
                    }}
                >
                    {[0, 1, 2].map((dot) => (
                        <span key={dot} className="size-1.5 rounded-full bg-wrapped-ink/60" />
                    ))}
                </m.div>
            ))}
            <Page>
                <Title text="Nos murais das suas turmas, rolaram" />
                <div className="flex flex-col gap-2">
                    {stats.map((stat, index) => (
                        <Rise
                            key={stat.label}
                            delay={0.8 + index * 0.25}
                            className="flex items-baseline gap-3"
                        >
                            <span className="text-6xl font-black tracking-tighter">
                                <CountUp value={stat.value} delay={0.8 + index * 0.25} />
                            </span>
                            <span className="text-2xl font-black">{stat.label}</span>
                        </Rise>
                    ))}
                </div>
                {posts.chattiest && (
                    <Pop
                        delay={2}
                        rotate={-3}
                        className="flex items-start gap-3 rounded-3xl rounded-bl-none bg-wrapped-ink p-4 text-white"
                    >
                        <MessageCircle className="size-6 shrink-0 text-wrapped-cyan" />
                        <span className="text-base">
                            A turma mais tagarela foi{' '}
                            <strong className="font-black">{posts.chattiest.name}</strong>, com{' '}
                            <CountPlural
                                count={posts.chattiest.count}
                                one="notícia"
                                many="notícias"
                                delay={2.2}
                            />
                            .
                        </span>
                    </Pop>
                )}
            </Page>
        </>
    );
}

const GRADE_COLORS: Record<string, string> = {
    SS: 'bg-wrapped-green',
    MS: 'bg-wrapped-lime',
    MM: 'bg-wrapped-yellow',
    MI: 'bg-wrapped-orange',
    II: 'bg-wrapped-red',
    SR: 'bg-wrapped-pink'
};

function Grades({ grades }: { grades: NonNullable<Wrapped['grades']> }) {
    const max = Math.max(...grades.counts.map((item) => item.count));
    const [top] = grades.counts;
    return (
        <>
            <Sparkle className="top-28 right-10 size-8 text-wrapped-lime" delay={0.5} />
            <Page>
                <Title text="E as menções?" className="text-5xl" />
                <div className="flex flex-col gap-3">
                    {grades.counts.map((item, index) => (
                        <div key={item.grade} className="flex items-center gap-3">
                            <span className="w-10 text-xl font-black">{item.grade}</span>
                            <m.div
                                className={cn(
                                    'h-10 origin-left rounded-full',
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
                        </div>
                    ))}
                </div>
                <Rise delay={1.8} className="flex flex-col gap-3">
                    <span className="text-lg font-bold">
                        {top.grade === 'SS'
                            ? 'Você fechou com SS em:'
                            : `Sua melhor menção, ${top.grade}, veio em:`}
                    </span>
                    <span className="flex flex-wrap gap-2">
                        {grades.best.map((name) => (
                            <span
                                key={name}
                                className="rounded-full bg-white px-3 py-1 text-sm font-black text-wrapped-ink"
                            >
                                {name}
                            </span>
                        ))}
                    </span>
                </Rise>
                {grades.pending > 0 && (
                    <Rise
                        delay={2.4}
                        className="flex items-start gap-2 rounded-2xl bg-white/10 p-3 text-sm text-white/80"
                    >
                        <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
                        <span>
                            <CountPlural
                                count={grades.pending}
                                one="turma ainda está"
                                many="turmas ainda estão"
                                delay={2.4}
                            />{' '}
                            sem menção: alguns professores podem não ter lançado.
                        </span>
                    </Rise>
                )}
            </Page>
        </>
    );
}

function Persona({ wrapped }: { wrapped: Wrapped }) {
    return (
        <>
            <Rings className="top-1/2 left-1/2 size-96 -translate-x-1/2 -translate-y-1/3 text-white" />
            <Sparkle className="top-28 left-8 size-8 text-white" delay={2} />
            <Sparkle className="right-8 bottom-24 size-10 text-wrapped-ink" delay={2.4} />
            <Page className="items-center text-center">
                <Title
                    text={`Sua personalidade acadêmica de ${wrapped.year} é...`}
                    className="text-3xl"
                />
                <div className="perspective-distant">
                    <m.div
                        className="flex flex-col items-center gap-4 rounded-4xl bg-wrapped-ink p-8 text-white shadow-2xl"
                        initial={{ rotateY: 180, scale: 0.6, opacity: 0 }}
                        animate={{ rotateY: 0, scale: 1, opacity: 1 }}
                        transition={{ type: 'spring', bounce: 0.35, visualDuration: 1, delay: 1.6 }}
                    >
                        <Vinyl className="size-24" labelClassName="bg-wrapped-pink" duration={3} />
                        <span className="text-4xl leading-none font-black tracking-tighter text-balance text-wrapped-yellow">
                            {wrapped.persona.title}
                        </span>
                        <span className="text-lg text-white/85">{wrapped.persona.description}</span>
                    </m.div>
                </div>
            </Page>
        </>
    );
}

function Summary({ wrapped, restart }: { wrapped: Wrapped; restart: () => void }) {
    const stats = wrappedStats(wrapped);
    const columns = wrappedColumns(wrapped);

    return (
        <>
            <Blob className="-top-24 -left-24 size-80 bg-wrapped-green/40" />
            <Blob className="-right-24 -bottom-24 size-80 bg-wrapped-pink/40" delay={0.4} />
            <Page className="justify-between gap-4 pt-24 pb-8">
                <Rise className="flex flex-col gap-4 rounded-4xl bg-linear-to-br from-wrapped-green to-wrapped-lime p-5 text-wrapped-ink shadow-2xl">
                    <div className="flex items-center gap-4">
                        <div className="relative">
                            <Vinyl
                                className="absolute top-2 -right-8 size-20"
                                labelClassName="bg-wrapped-pink"
                            />
                            <Portrait
                                name={wrapped.firstName}
                                photo={wrapped.photo}
                                className="relative aspect-3/4 w-20 rounded-2xl text-2xl shadow-xl"
                            />
                        </div>
                        <div className="ml-8 flex min-w-0 flex-col">
                            <span className="text-xs font-black tracking-widest uppercase">
                                Wrapped {wrapped.year}
                            </span>
                            <span className="text-3xl leading-none font-black tracking-tighter">
                                {wrapped.firstName}
                            </span>
                            {wrapped.course && (
                                <span className="line-clamp-1 text-sm font-medium">
                                    {wrapped.course}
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
                                            <li key={item} className="line-clamp-1">
                                                {index + 1} {item}
                                            </li>
                                        ))}
                                    </ol>
                                </div>
                            ))}
                        </div>
                    )}
                    <div className="grid grid-cols-2 gap-3">
                        {stats.map((stat) => (
                            <div key={stat.label} className="flex flex-col">
                                <span className="text-xs font-bold opacity-70">{stat.label}</span>
                                <span className="text-2xl font-black tracking-tighter">
                                    {stat.value}
                                </span>
                            </div>
                        ))}
                    </div>
                    <div className="flex flex-col rounded-2xl bg-wrapped-ink px-4 py-3 text-white">
                        <span className="text-xs font-bold text-white/70">Personalidade</span>
                        <span className="text-lg font-black text-wrapped-yellow">
                            {wrapped.persona.title}
                        </span>
                    </div>
                </Rise>
                <Rise delay={0.6}>
                    <ShareActions wrapped={wrapped} restart={restart} />
                </Rise>
            </Page>
        </>
    );
}

type ShareState = 'idle' | 'busy' | 'failed';

function ShareActions({ wrapped, restart }: { wrapped: Wrapped; restart: () => void }) {
    const [state, setState] = useState<ShareState>('idle');
    const filename = `wrapped-${wrapped.year}-resumo.png`;

    const run = async (action: (blob: Blob) => Promise<void>) => {
        setState('busy');
        try {
            await action(await createWrappedPng(wrapped));
            setState('idle');
        } catch {
            setState('failed');
        }
    };

    const share = (blob: Blob) => shareImage(blob, filename, `Meu Followw Wrapped ${wrapped.year}`);

    const busy = state === 'busy';
    return (
        <div className="flex flex-col gap-3">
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
                <button
                    type="button"
                    onClick={() => void run(async (blob) => saveFile(blob, filename))}
                    disabled={busy}
                    className="flex flex-1 items-center justify-center gap-2 rounded-full bg-white/15 px-4 py-3 font-bold whitespace-nowrap transition hover:bg-white/25 focus-visible:focus-ring disabled:opacity-70"
                >
                    <Download className="size-4" />
                    Baixar PNG
                </button>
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
        </div>
    );
}

function Empty({ wrapped }: { wrapped: Wrapped }) {
    return (
        <Page className="items-center text-center">
            <Vinyl className="size-48" labelClassName="bg-wrapped-pink">
                <FollowwLogo className="size-8" />
            </Vinyl>
            <Title text={`Ainda não encontramos turmas de ${wrapped.year}.`} className="text-3xl" />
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
    );
}

/** Sequência de histórias do Wrapped, pulando as que não têm dado para contar. */
const MIN_UNITS = 4;
const MIN_TOUGHEST_DAY_ABSENCES = 5;

/** O dia mais difícil só vale contar quando se destaca dos outros dias com aula. */
function toughestDayStandsOut(
    attendance: Wrapped['attendance']
): attendance is NonNullable<Wrapped['attendance']> {
    const days = attendance?.weekdays.filter((day) => day.presences + day.absences > 0) ?? [];
    const toughest = days.find((day) => day.weekday === attendance?.toughestWeekday);
    return (
        !!toughest &&
        toughest.absences >= MIN_TOUGHEST_DAY_ABSENCES &&
        days.some((day) => day.absences !== toughest.absences)
    );
}

export function buildStories(wrapped: Wrapped): Story[] {
    const { attendance, subjects } = wrapped;
    const file = (slug: string) => `wrapped-${wrapped.year}-${slug}`;
    const stories: (Story | false | null)[] = [
        {
            id: 'intro',
            file: file('abertura'),
            shareAfter: 2.4,
            label: `Seu ${wrapped.year} na UnB`,
            duration: 6500,
            className: 'bg-wrapped-ink text-white',
            render: () => <Intro wrapped={wrapped} />
        },
        wrapped.campusYear != null && {
            id: 'campus-year',
            file: file('ano-na-unb'),
            shareAfter: 2.6,
            label: `Seu ${wrapped.campusYear}º ano na UnB`,
            duration: 6500,
            light: true,
            className: 'bg-wrapped-yellow text-wrapped-ink',
            render: () => <CampusYear year={wrapped.year} campusYear={wrapped.campusYear!} />
        }
    ];
    if (subjects.count === 0) {
        stories.push({
            id: 'empty',
            file: file('sem-turmas'),
            label: 'Sem turmas no ano',
            duration: null,
            className: 'bg-wrapped-violet text-white',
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
            duration: 7000,
            className: 'bg-wrapped-violet text-white',
            render: () => <Subjects wrapped={wrapped} />
        },
        wrapped.courseProgress && {
            id: 'course',
            file: file('progresso-no-curso'),
            shareAfter: 3,
            label: 'Progresso no curso',
            duration: 7500,
            light: true,
            className: 'bg-wrapped-green text-wrapped-ink',
            render: () => <Course course={wrapped.courseProgress!} />
        },
        subjects.units.length >= MIN_UNITS && {
            id: 'units',
            file: file('departamentos'),
            shareAfter: 2.4,
            label: 'Departamentos',
            duration: 7500,
            light: true,
            className: 'bg-wrapped-lime text-wrapped-ink',
            render: () => <Units wrapped={wrapped} />
        },
        attendance && {
            id: 'attendance',
            file: file('presenca'),
            shareAfter: 3,
            label: 'Presença',
            duration: 8000,
            className: 'bg-wrapped-blue text-white',
            render: () => <Attendance attendance={attendance} />
        },
        attendance &&
            Math.max(attendance.morning, attendance.night) >= 3 && {
                id: 'clock',
                file: file('horario'),
                shareAfter: 2.4,
                label: attendance.morning >= attendance.night ? 'Aulas cedo' : 'Aulas à noite',
                duration: 7000,
                light: attendance.morning >= attendance.night,
                className:
                    attendance.morning >= attendance.night
                        ? 'bg-wrapped-orange text-wrapped-ink'
                        : 'bg-wrapped-ink text-white',
                render: () => <Clock attendance={attendance} />
            },
        toughestDayStandsOut(attendance) && {
            id: 'weekday',
            file: file('dia-mais-dificil'),
            shareAfter: 2.6,
            label: 'Dia mais difícil',
            duration: 7500,
            light: true,
            className: 'bg-wrapped-cream text-wrapped-ink',
            render: () => <Weekday attendance={attendance} />
        },
        wrapped.leastLoved.length > 0
            ? {
                  id: 'least-loved',
                  file: file('menos-queridas'),
                  shareAfter: 3.2,
                  label: 'Matérias que você menos gostou de ir',
                  duration: 9000,
                  className: 'bg-wrapped-red text-white',
                  render: () => <LeastLoved subjects={wrapped.leastLoved} />
              }
            : attendance && {
                  id: 'perfect',
                  file: file('zero-faltas'),
                  shareAfter: 2,
                  label: 'Nenhuma falta',
                  duration: 7000,
                  light: true,
                  className: 'bg-wrapped-yellow text-wrapped-ink',
                  render: () => <Perfect attendance={attendance} />
              },
        wrapped.mostLoved && {
            id: 'most-loved',
            file: file('mais-querida'),
            shareAfter: 2.2,
            label: 'Matéria mais frequentada',
            duration: 7000,
            light: true,
            className: 'bg-wrapped-pink text-wrapped-ink',
            render: () => <MostLoved subject={wrapped.mostLoved!} />
        },
        numberTiles(wrapped).length >= 2 && {
            id: 'numbers',
            file: file('numeros'),
            shareAfter: 3.2,
            label: 'Números do ano',
            duration: 8000,
            className: 'bg-wrapped-ink text-white',
            render: () => <Numbers wrapped={wrapped} />
        },
        wrapped.professors.length > 0 && {
            id: 'professors',
            file: file('professores'),
            shareAfter: 2.4,
            label: 'Professores do ano',
            duration: 9000,
            light: true,
            className: 'bg-wrapped-yellow text-wrapped-ink',
            render: () => <Professors professors={wrapped.professors} />
        },
        wrapped.classmates && {
            id: 'classmates',
            file: file('colegas'),
            shareAfter: 2.8,
            label: 'Colegas de turma',
            duration: 9000,
            className: 'bg-linear-to-br from-wrapped-violet to-wrapped-blue text-white',
            render: () => (
                <Classmates
                    classmates={wrapped.classmates!}
                    name={wrapped.firstName}
                    photo={wrapped.photo}
                />
            )
        },
        wrapped.posts && {
            id: 'posts',
            file: file('murais'),
            shareAfter: 2.6,
            label: 'Murais das turmas',
            duration: 8000,
            light: true,
            className: 'bg-wrapped-cyan text-wrapped-ink',
            render: () => <Posts posts={wrapped.posts!} />
        },
        wrapped.grades && {
            id: 'grades',
            file: file('mencoes'),
            shareAfter: 2.4,
            label: 'Menções',
            duration: 8500,
            className: 'bg-wrapped-ink text-white',
            render: () => <Grades grades={wrapped.grades!} />
        },
        {
            id: 'persona',
            file: file('personalidade'),
            shareAfter: 2.8,
            label: 'Personalidade acadêmica',
            duration: 8500,
            light: true,
            className:
                'bg-linear-to-br from-wrapped-pink via-wrapped-orange to-wrapped-yellow text-wrapped-ink',
            render: () => <Persona wrapped={wrapped} />
        },
        {
            id: 'summary',
            file: file('resumo'),
            label: 'Resumo',
            duration: null,
            className: 'bg-wrapped-ink text-white',
            render: ({ restart }) => <Summary wrapped={wrapped} restart={restart} />
        }
    );
    return stories.filter((story) => !!story);
}
