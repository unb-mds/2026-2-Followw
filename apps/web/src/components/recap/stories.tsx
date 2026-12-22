/** As cartas do recap do mês, na mesma linguagem do Wrapped. */
import type { Recap } from '@followw/core/lib/recap/summary.ts';

import { m } from 'motion/react';

import type { Story } from '#/components/wrapped/WrappedPlayer';

import { RecapActions } from '#/components/recap/RecapActions';
import {
    CalendarGrid,
    Confetti,
    CountUp,
    Paper,
    Pop,
    Rise,
    Scribble,
    Tape,
    Words
} from '#/components/wrapped/effects';
import { monthLabel } from '#/lib/recap';
import { recapConfig } from '#/lib/recap-config';
import { cn } from '#/lib/shadcn';

const ECHOES = ['text-white/20', 'text-white/12', 'text-white/6'];
const SHARE_AFTER = 2.2;
const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'] as const;
const SHIFTS = [
    ['morning', 'Manhã'],
    ['afternoon', 'Tarde'],
    ['night', 'Noite']
] as const;

const monthName = ({ month }: Recap) => monthLabel(month).split(' ')[0];
const fileName = ({ month }: Recap, card: string) => `followw-recap-${month}-${card}`;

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

const Title = ({ text, delay = 0 }: { text: string; delay?: number }) => (
    <h2 className="text-4xl leading-none font-black tracking-tighter text-balance">
        <Words text={text} delay={delay} />
    </h2>
);

function Huge({ value, suffix, delay }: { value: number; suffix: string; delay: number }) {
    return (
        <Pop delay={delay} rotate={8} className="w-fit">
            <span className="block text-9xl leading-none font-black tracking-tighter">
                <CountUp value={value} delay={delay + 0.1} duration={1} />
                <span className="text-5xl">{suffix}</span>
            </span>
        </Pop>
    );
}

function hoursStory(recap: Recap): Story {
    const name = monthName(recap);
    return {
        id: 'horas',
        label: 'Tempo em aula',
        file: fileName(recap, 'horas'),
        shareAfter: SHARE_AFTER,
        className: 'bg-wrapped-purple text-white',
        render: () => (
            <>
                <div aria-hidden className="absolute top-14 -right-2 flex flex-col items-end">
                    {ECHOES.map((tone, index) => (
                        <m.span
                            key={tone}
                            className={cn(
                                'text-7xl leading-none font-black tracking-tighter',
                                tone
                            )}
                            initial={{ opacity: 0, y: -24 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.6, delay: 0.1 + index * 0.12 }}
                        >
                            {name}
                        </m.span>
                    ))}
                </div>
                <Page>
                    <Title text={`Seu ${name.toLowerCase()} teve`} delay={0.4} />
                    <Huge value={recap.hours} suffix="h" delay={0.9} />
                    <Rise delay={1.4} className="relative w-fit text-4xl font-black">
                        de aula.
                        <Scribble
                            shape="underline"
                            className="inset-x-0 -bottom-3 h-4 w-full text-wrapped-ipe"
                            delay={1.9}
                        />
                    </Rise>
                    <Rise delay={1.8} className="max-w-xs text-lg font-medium">
                        Foram {recap.days} dias de aula previstos no seu horário.
                    </Rise>
                </Page>
            </>
        )
    };
}

function subjectsStory(recap: Recap): Story {
    const shown = recap.subjects.slice(0, recapConfig.maxSubjects);
    const many = shown.length > 5;
    return {
        id: 'materias',
        label: 'Matérias do mês',
        file: fileName(recap, 'materias'),
        shareAfter: SHARE_AFTER,
        light: true,
        className: 'bg-wrapped-ipe text-wrapped-ink',
        render: () => (
            <Page>
                <Title text="Onde você passou o mês" />
                <Paper
                    delay={0.6}
                    paperClassName={cn('flex flex-col px-6', many ? 'gap-2 py-5' : 'gap-4 py-8')}
                >
                    {shown.map((subject, index) => (
                        <Rise
                            key={subject.name}
                            delay={0.9 + index * 0.15}
                            className="flex items-baseline gap-3"
                        >
                            <span className="text-3xl font-black tracking-tighter">
                                {index + 1}
                            </span>
                            <span
                                className={cn(
                                    'min-w-0 flex-1 leading-tight font-bold',
                                    many ? 'text-sm' : 'text-lg'
                                )}
                            >
                                {subject.name}
                            </span>
                            <span className="font-black">{subject.hours}h</span>
                        </Rise>
                    ))}
                </Paper>
            </Page>
        )
    };
}

function rhythmStory(recap: Recap): Story {
    return {
        id: 'ritmo',
        label: 'Ritmo da semana',
        file: fileName(recap, 'ritmo'),
        shareAfter: SHARE_AFTER,
        light: true,
        className: 'bg-wrapped-paper text-wrapped-ink',
        render: () => (
            <>
                <CalendarGrid highlightWeekdays={[recap.busiestWeekday]} />
                <Page>
                    <Title text="Seu dia mais puxado foi" />
                    <Pop delay={0.9} className="relative w-fit">
                        <span className="block text-7xl leading-none font-black tracking-tighter text-wrapped-red">
                            {WEEKDAYS[recap.busiestWeekday]}
                        </span>
                        <Scribble
                            shape="circle"
                            className="-inset-x-4 -inset-y-3 h-[calc(100%+1.5rem)] w-[calc(100%+2rem)] text-wrapped-ink"
                            delay={1.4}
                        />
                    </Pop>
                    <div className="grid grid-cols-3 gap-3 pt-4">
                        {SHIFTS.map(([key, label], index) => (
                            <Rise
                                key={key}
                                delay={1.6 + index * 0.15}
                                className="relative flex flex-col items-center bg-wrapped-ink py-4 text-white wrapped-torn"
                            >
                                <span className="text-3xl font-black">{recap.shifts[key]}h</span>
                                <span className="text-sm font-bold">{label}</span>
                            </Rise>
                        ))}
                    </div>
                </Page>
            </>
        )
    };
}

/** Presença quando há chamada; sem ela, os dias sem aula do mês. */
function attendanceStory(recap: Recap): Story | null {
    const { attendance, holidays } = recap;
    if (!attendance) return holidays.length ? holidaysStory(recap) : null;
    return {
        id: 'presenca',
        label: 'Presença',
        file: fileName(recap, 'presenca'),
        shareAfter: SHARE_AFTER,
        className: 'bg-wrapped-teal text-white',
        render: () => (
            <>
                {attendance.percentage >= 90 && <Confetti />}
                <Page>
                    <Title text="Você marcou presença em" />
                    <Huge value={attendance.percentage} suffix="%" delay={0.8} />
                    <Rise delay={1.5} className="text-2xl font-black tracking-tight">
                        das aulas com chamada.
                    </Rise>
                    <Rise delay={1.9} className="text-lg font-medium">
                        {attendance.presences} presenças e {attendance.absences} faltas lançadas até
                        agora.
                    </Rise>
                </Page>
            </>
        )
    };
}

function holidaysStory(recap: Recap): Story {
    return {
        id: 'folgas',
        label: 'Dias sem aula',
        file: fileName(recap, 'folgas'),
        shareAfter: SHARE_AFTER,
        className: 'bg-wrapped-red text-white',
        render: () => (
            <Page>
                <Title text="E o mês ainda teve respiro" />
                <div className="flex flex-col gap-4">
                    {recap.holidays.slice(0, 4).map((holiday, index) => (
                        <Pop key={holiday} delay={0.8 + index * 0.2} rotate={index % 2 ? 6 : -6}>
                            <span className="relative block bg-wrapped-paper px-5 py-4 text-xl font-black text-wrapped-ink wrapped-torn">
                                <Tape className="-top-3 -left-3 -rotate-12" delay={1.2} />
                                {holiday}
                            </span>
                        </Pop>
                    ))}
                </div>
            </Page>
        )
    };
}

function summaryStory(recap: Recap): Story {
    const rows: [string, string][] = [
        ['Horas de aula', `${recap.hours}h`],
        ['Dias de aula', String(recap.days)],
        ['Matérias', String(recap.subjects.length)],
        ['Dia mais puxado', WEEKDAYS[recap.busiestWeekday]]
    ];
    if (recap.attendance) rows.push(['Presença', `${recap.attendance.percentage}%`]);
    return {
        id: 'resumo',
        label: 'Resumo do mês',
        file: fileName(recap, 'resumo'),
        className: 'bg-wrapped-chalkboard text-white',
        render: ({ restart }) => (
            <Page className="items-stretch gap-4 pt-16 pb-6">
                <Title text={`${monthName(recap)} ${recap.month.slice(0, 4)}, resumido`} />
                <Paper delay={0.6} rotate={2} paperClassName="flex flex-col px-6 py-4">
                    {rows.map(([label, value], index) => (
                        <Rise
                            key={label}
                            delay={0.9 + index * 0.15}
                            className="flex items-baseline justify-between gap-3 border-b border-wrapped-ink/15 py-2 last:border-0"
                        >
                            <span className="font-bold">{label}</span>
                            <span className="text-2xl font-black tracking-tighter">{value}</span>
                        </Rise>
                    ))}
                    {recap.subjects[0] && (
                        <Rise delay={1.8} className="pt-3 text-center text-sm font-bold">
                            Matéria do mês: {recap.subjects[0].name}
                        </Rise>
                    )}
                </Paper>
                <Rise delay={0.6}>
                    <RecapActions filename={`${fileName(recap, 'resumo')}.png`} restart={restart} />
                </Rise>
            </Page>
        )
    };
}

/** As cartas que este mês rende, na ordem. */
export function buildRecapStories(recap: Recap): Story[] {
    return [
        hoursStory(recap),
        subjectsStory(recap),
        rhythmStory(recap),
        attendanceStory(recap),
        summaryStory(recap)
    ].filter((story) => story !== null);
}
