import { Link } from '@tanstack/react-router';
import { ArrowRight } from 'lucide-react';

import { useCardTransition } from '#/components/wrapped/card-transition';
import { WrappedCoverPattern } from '#/components/wrapped/WrappedCoverPattern';
import { monthLabel, useRecap, useWarmAttendance } from '#/lib/recap';

/** Cartão do Início: só aparece na virada do mês, para quem teve aula nele. */
export function RecapCard() {
    const { recap, classroomIds } = useRecap({ enabled: true });
    useWarmAttendance(recap ? classroomIds : []);
    const transition = useCardTransition('open');
    if (!recap) return null;
    const month = monthLabel(recap.month).split(' ')[0];
    return (
        <Link
            to="/recap"
            viewTransition={transition}
            className="group @container relative isolate block overflow-hidden rounded-3xl bg-wrapped-purple text-white shadow-lg [--wrapped-pattern-color:white] focus-visible:focus-ring"
        >
            <WrappedCoverPattern word="RECAP" year={month.toUpperCase()} />
            <div className="flex flex-col gap-6 p-6 @xl:p-8">
                <div className="flex flex-col gap-3">
                    <h2 className="max-w-xl text-3xl leading-none font-black tracking-tighter text-balance @xl:text-5xl">
                        Seu recap de {month.toLowerCase()} chegou.
                    </h2>
                    <p className="max-w-md text-base text-white/80 @xl:text-lg">
                        O seu mês em aula, em poucas cartas
                    </p>
                </div>
                <span className="flex -rotate-1 items-center gap-2 self-end bg-white px-6 py-3 text-xl font-black tracking-tight text-wrapped-purple drop-shadow-lg transition-transform wrapped-torn group-hover:rotate-0">
                    Iniciar
                    <ArrowRight
                        aria-hidden
                        className="size-5 transition-transform group-hover:translate-x-1"
                    />
                </span>
            </div>
        </Link>
    );
}
