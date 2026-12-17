import { type PersonaKey, previewPersona, type Wrapped } from '@followw/core/lib/wrapped.ts';
import { ChevronLeft, ChevronRight, LockKeyhole } from 'lucide-react';
import { m, useReducedMotion } from 'motion/react';
import { type CSSProperties, memo, useRef, useState } from 'react';

import { PERSONAS, PERSONA_STYLES, PersonaIcon } from '#/components/wrapped/PersonaArt';
import { cn } from '#/lib/shadcn';
import '#/components/wrapped/persona-card.css';

type Personality = Wrapped['persona'];

const ambientOf = (key: PersonaKey) => {
    const { cardToken, ambientToken = cardToken } = PERSONA_STYLES[key];
    return ambientToken;
};
const AMBIENT_TOKENS = [...new Set(PERSONAS.map(ambientOf))];

export function PersonaDeck({
    unlocked,
    selected,
    year,
    onSelect
}: {
    unlocked: Personality[];
    selected: PersonaKey;
    year: number;
    onSelect?: (key: PersonaKey) => void;
}) {
    const [browsedKey, setBrowsedKey] = useState<PersonaKey>();
    const currentKey = browsedKey ?? selected;
    const [leaving, setLeaving] = useState<{
        card: Personality;
        locked: boolean;
        side: number;
        offset: number;
    } | null>(null);
    const drag = useRef<{ id: number; x: number; y: number } | null>(null);
    const [offset, setOffset] = useState(0);
    const reduced = useReducedMotion();
    const earned = new Map(unlocked.map((card) => [card.key, card]));
    const order = [...earned.keys(), ...PERSONAS.filter((key) => !earned.has(key))];
    const index = order.indexOf(currentKey);
    const current = earned.get(currentKey) ?? previewPersona(currentKey);
    const locked = !earned.has(currentKey);
    const { cardToken } = PERSONA_STYLES[currentKey];
    const ambientToken = ambientOf(currentKey);

    function turn(step: number) {
        const next = order[(index + step + order.length) % order.length];
        if (order.length < 2 || leaving) return resetDrag();

        if (!reduced) setLeaving({ card: current, locked, side: -step, offset });
        setBrowsedKey(next);
        onSelect?.(next);
        resetDrag();
    }

    function resetDrag() {
        drag.current = null;
        setOffset(0);
    }

    return (
        <>
            <div aria-hidden className="persona-stage pointer-events-none absolute inset-0">
                {AMBIENT_TOKENS.map((token) => (
                    <div
                        key={token}
                        className="persona-light"
                        data-active={token === ambientToken || undefined}
                        style={
                            { '--persona-light': `var(--color-wrapped-${token})` } as CSSProperties
                        }
                    />
                ))}
            </div>
            <h2 className="relative px-7 text-3xl leading-none font-black tracking-tighter text-balance">
                {locked
                    ? `Personalidades acadêmicas de ${year}`
                    : `Sua personalidade acadêmica de ${year}`}
            </h2>
            <div className="relative flex min-h-0 w-full flex-1 flex-col items-center gap-7">
                <div className="relative flex max-h-104 min-h-0 w-full max-w-112 flex-1 items-center justify-center">
                    <div
                        data-material={cardToken}
                        data-locked={locked || undefined}
                        className="persona-stack relative h-full w-3/4 max-w-84 touch-pan-y select-none"
                        style={
                            {
                                '--persona-metal': `var(--color-wrapped-${cardToken})`
                            } as CSSProperties
                        }
                    >
                        <div
                            className="absolute inset-0 z-10 cursor-grab will-change-transform active:cursor-grabbing"
                            aria-live="polite"
                            aria-atomic="true"
                            onPointerDown={(event) => {
                                if (leaving || !event.isPrimary || event.button !== 0) return;
                                event.currentTarget.setPointerCapture(event.pointerId);
                                drag.current = {
                                    id: event.pointerId,
                                    x: event.clientX,
                                    y: event.clientY
                                };
                            }}
                            onPointerMove={(event) => {
                                const start = drag.current;
                                if (!start || start.id !== event.pointerId) return;
                                const dx = event.clientX - start.x;
                                if (Math.abs(event.clientY - start.y) > Math.max(8, Math.abs(dx)))
                                    return resetDrag();
                                const limit = order.length > 1 ? 140 : 18;
                                setOffset(Math.max(-limit, Math.min(limit, dx)));
                            }}
                            onPointerUp={(event) => {
                                const start = drag.current;
                                if (!start || start.id !== event.pointerId) return;
                                const dx = event.clientX - start.x;
                                if (
                                    Math.abs(dx) >= 40 &&
                                    Math.abs(dx) > Math.abs(event.clientY - start.y)
                                )
                                    turn(dx < 0 ? 1 : -1);
                                else resetDrag();
                            }}
                            onLostPointerCapture={resetDrag}
                            onPointerCancel={resetDrag}
                            style={{
                                transform: `translateX(${offset}px) rotate(${offset / 12}deg)`,
                                transition:
                                    offset || leaving || reduced
                                        ? 'none'
                                        : 'transform 220ms ease-out'
                            }}
                        >
                            <m.div
                                key={currentKey}
                                className="size-full will-change-transform"
                                initial={
                                    reduced
                                        ? false
                                        : { scale: 0.94, rotate: leaving ? leaving.side * 5 : -5 }
                                }
                                animate={{ scale: 1, rotate: 0 }}
                                transition={{ type: 'spring', duration: 0.55, bounce: 0.22 }}
                            >
                                <Card card={current} locked={locked} year={year} />
                            </m.div>
                        </div>
                        {leaving && (
                            <m.div
                                aria-hidden
                                data-wrapped-control=""
                                className="pointer-events-none absolute inset-0 will-change-transform"
                                initial={{
                                    x: leaving.offset,
                                    rotate: leaving.offset / 12,
                                    zIndex: 15
                                }}
                                animate={{
                                    x: [leaving.offset, leaving.side * 205, leaving.side * 8],
                                    y: [0, -22, 0],
                                    rotate: [
                                        leaving.offset / 12,
                                        leaving.side * 18,
                                        leaving.side * 6
                                    ],
                                    scale: [1, 0.98, 0.94],
                                    zIndex: [15, 15, 2, 2],
                                    opacity: [1, 1, 1, 0]
                                }}
                                transition={{
                                    duration: 0.58,
                                    ease: 'easeInOut',
                                    times: [0, 0.45, 1],
                                    zIndex: { times: [0, 0.44, 0.46, 1], duration: 0.58 },
                                    opacity: { times: [0, 0.5, 0.85, 1], duration: 0.58 }
                                }}
                                onAnimationComplete={() => setLeaving(null)}
                            >
                                <Card card={leaving.card} locked={leaving.locked} year={year} />
                            </m.div>
                        )}
                    </div>
                    {[-1, 1].map((step) => {
                        if (order.length < 2) return null;
                        const Arrow = step === 1 ? ChevronRight : ChevronLeft;
                        return (
                            <button
                                key={step}
                                type="button"
                                data-wrapped-control=""
                                aria-label={
                                    step === 1 ? 'Próxima personalidade' : 'Personalidade anterior'
                                }
                                className={cn(
                                    'absolute z-20 flex size-11 items-center justify-center transition-opacity hover:opacity-70 focus-visible:focus-ring',
                                    step === 1 ? 'right-1' : 'left-1'
                                )}
                                onClick={() => turn(step)}
                            >
                                <Arrow aria-hidden className="size-7" />
                            </button>
                        );
                    })}
                </div>
                <p
                    aria-live="polite"
                    className="w-3/4 max-w-84 shrink-0 text-sm leading-snug text-balance text-white"
                >
                    {current.criterion}
                </p>
            </div>
        </>
    );
}

const Card = memo(function Card({
    card,
    locked,
    year
}: {
    card: Personality;
    locked: boolean;
    year: number;
}) {
    const { cardToken, petals } = PERSONA_STYLES[card.key];
    return (
        <div
            data-material={cardToken}
            className="persona-foil relative flex size-full flex-col overflow-hidden rounded-3xl px-6 py-5 text-black"
            style={{ '--persona-metal': `var(--color-wrapped-${cardToken})` } as CSSProperties}
        >
            <div
                aria-hidden
                className="flex items-center justify-between text-xs font-black tracking-tight"
            >
                <span>
                    followw<span className="font-medium"> wrapped</span>
                </span>
                <span className="font-mono tracking-widest">{year}</span>
            </div>
            <div className="relative flex min-h-0 flex-1 items-center justify-center">
                {petals != null && (
                    <svg
                        aria-hidden
                        viewBox="0 0 200 200"
                        className="absolute size-full"
                        fill="none"
                    >
                        <g stroke="currentColor" strokeWidth="0.5" opacity="0.32">
                            {Array.from({ length: petals * 2 }, (_, i) => (
                                <ellipse
                                    key={i}
                                    cx="100"
                                    cy="100"
                                    rx="96"
                                    ry="68"
                                    transform={`rotate(${(i * 90) / petals} 100 100)`}
                                />
                            ))}
                        </g>
                        <circle
                            cx="100"
                            cy="100"
                            r="65"
                            stroke="white"
                            strokeOpacity="0.7"
                            strokeWidth="0.7"
                        />
                    </svg>
                )}
                <PersonaIcon
                    persona={card.key}
                    className="persona-symbol relative h-3/5 w-3/5 object-contain"
                />
            </div>
            {locked && (
                <div aria-hidden className="pointer-events-none absolute inset-0 bg-black/70" />
            )}
            <div
                className={cn(
                    'relative flex flex-col items-center gap-2 pb-2',
                    locked && 'text-white'
                )}
            >
                <span className="text-2xl leading-none font-black tracking-tight text-balance">
                    {card.title}
                </span>
                {locked ? (
                    <span className="flex items-center gap-1.5 text-sm font-semibold text-white/85">
                        <LockKeyhole aria-hidden className="size-4" />
                        Não desbloqueado
                    </span>
                ) : (
                    <span className="text-sm leading-tight font-medium text-balance">
                        {card.description}
                    </span>
                )}
            </div>
        </div>
    );
});
