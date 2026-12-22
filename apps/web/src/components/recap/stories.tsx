/** As cartas do recap do mês, na mesma linguagem do Wrapped. */
import type { Recap } from '@followw/core/lib/recap/summary.ts';

import { m } from 'motion/react';

import type { Story } from '#/components/wrapped/WrappedPlayer';

import { CountUp, Paper, Pop, Rise, Scribble, Words } from '#/components/wrapped/effects';
import { monthLabel } from '#/lib/recap';
import { cn } from '#/lib/shadcn';

const ECHOES = ['text-white/20', 'text-white/12', 'text-white/6'];
const SHARE_AFTER = 2.2;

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

/** As cartas que este mês rende, na ordem. */
export function buildRecapStories(recap: Recap): Story[] {
    return [hoursStory(recap)].filter((story) => story !== null);
}
