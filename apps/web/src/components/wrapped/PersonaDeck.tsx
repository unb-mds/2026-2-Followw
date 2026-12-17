import { type PersonaKey, previewPersona, type Wrapped } from '@followw/core/lib/wrapped.ts';
import { ChevronLeft, ChevronRight, LockKeyhole } from 'lucide-react';
import { m, useReducedMotion } from 'motion/react';
import { memo, useRef, useState } from 'react';

import { PERSONAS, PERSONA_STYLES, PersonaIcon } from '#/components/wrapped/PersonaArt';
import { cn } from '#/lib/shadcn';

declare module 'react' {
    interface CSSProperties {
        '--persona-light'?: string;
        '--persona-metal'?: string;
    }
}

type Personality = Wrapped['persona'];

interface Leaving {
    card: Personality;
    locked: boolean;
    side: number;
    offset: number;
    distance: number;
}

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
    const [leaving, setLeaving] = useState<Leaving | null>(null);
    const stack = useRef<HTMLDivElement>(null);
    const drag = useRef<{ id: number; x: number; y: number } | null>(null);
    const [offset, setOffset] = useState(0);
    const reduced = useReducedMotion();
    const earned = new Map(unlocked.map((card) => [card.key, card]));
    const order = [...earned.keys(), ...PERSONAS.filter((key) => !earned.has(key))];
    const index = order.indexOf(currentKey);
    const current = earned.get(currentKey) ?? previewPersona(currentKey);
    const locked = !earned.has(currentKey);
    const ambientToken = ambientOf(currentKey);

    function turn(step: number) {
        const next = order[(index + step + order.length) % order.length];
        if (order.length < 2 || leaving) return resetDrag();

        if (!reduced) {
            const distance = stack.current?.offsetWidth ?? 260;
            setLeaving({ card: current, locked, side: -step, offset, distance });
        }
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
                        style={{ '--persona-light': `var(--color-wrapped-${token})` }}
                    />
                ))}
            </div>
            {/* título, carta e critério centralizados juntos na altura que sobra */}
            <div className="relative flex min-h-0 w-full flex-1 flex-col items-center justify-center gap-9">
                <h2 className="relative px-7 text-3xl leading-none font-black tracking-tighter text-balance">
                    {locked
                        ? `Personalidades acadêmicas de ${year}`
                        : `Sua personalidade acadêmica de ${year}`}
                </h2>
                <div className="relative flex max-h-104 min-h-0 w-full max-w-112 flex-1 items-center justify-center">
                    <div
                        ref={stack}
                        data-locked={locked || undefined}
                        className="persona-stack relative h-full w-3/4 max-w-84 touch-pan-y select-none"
                    >
                        {/* as cartas de trás trocam de cor num fade, sem corte */}
                        {leaving && (
                            <Backs
                                key={`out-${leaving.card.key}`}
                                cardKey={leaving.card.key}
                                locked={leaving.locked}
                            />
                        )}
                        <Backs
                            key={currentKey}
                            cardKey={currentKey}
                            locked={locked}
                            fadeIn={!!leaving}
                        />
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
                                // com uma carta só, o arrasto resiste; com mais, segue o dedo
                                setOffset(order.length > 1 ? dx : Math.max(-18, Math.min(18, dx)));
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
                                // a nova carta sobe da posição da carta de trás
                                initial={
                                    reduced
                                        ? false
                                        : leaving
                                          ? {
                                                scale: 0.94,
                                                x: -leaving.side * 9,
                                                y: 4,
                                                rotate: -leaving.side * 6,
                                                opacity: 0
                                            }
                                          : { scale: 0.94, rotate: -5 }
                                }
                                animate={{ scale: 1, x: 0, y: 0, rotate: 0, opacity: 1 }}
                                transition={{
                                    type: 'spring',
                                    duration: 0.55,
                                    bounce: 0.22,
                                    opacity: { duration: 0.2 }
                                }}
                            >
                                <Card card={current} locked={locked} year={year} />
                            </m.div>
                        </div>
                        {leaving && (
                            <LeavingCard
                                leaving={leaving}
                                year={year}
                                onDone={() => setLeaving(null)}
                            />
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

// posição das cartas de fundo da pilha (`.persona-backs::before` e `::after`)
const BACK_LEFT = { x: -9, y: 3, rotate: -7 };
const BACK_RIGHT = { x: 9, y: 4, rotate: 6 };

/** A carta que sai pela lateral e volta para o fundo da pilha. */
function LeavingCard({
    leaving,
    year,
    onDone
}: {
    leaving: Leaving;
    year: number;
    onDone: () => void;
}) {
    const [tucked, setTucked] = useState(false);
    const back = leaving.side < 0 ? BACK_LEFT : BACK_RIGHT;
    return (
        <m.div
            aria-hidden
            data-wrapped-control=""
            // só passa para trás da nova carta quando já está fora dela
            className={cn(
                'pointer-events-none absolute inset-0 will-change-transform',
                tucked ? 'z-0' : 'z-10'
            )}
            initial={{ x: leaving.offset, rotate: leaving.offset / 12 }}
            animate={
                tucked
                    ? { ...back, scale: 1, opacity: 0 }
                    : {
                          // arrastada além do ponto de saída, segue de onde foi solta
                          x:
                              leaving.side *
                              Math.max(leaving.distance * 1.1, Math.abs(leaving.offset)),
                          y: -18,
                          rotate: leaving.side * 10,
                          scale: 0.98
                      }
            }
            transition={
                tucked
                    ? { duration: 0.4, ease: 'easeInOut', opacity: { delay: 0.3, duration: 0.2 } }
                    : { duration: 0.3, ease: [0.32, 0.72, 0, 1] }
            }
            onAnimationComplete={() => (tucked ? onDone() : setTucked(true))}
        >
            <Card card={leaving.card} locked={leaving.locked} year={year} />
        </m.div>
    );
}

function Backs({
    cardKey,
    locked,
    fadeIn = false
}: {
    cardKey: PersonaKey;
    locked: boolean;
    fadeIn?: boolean;
}) {
    const { cardToken } = PERSONA_STYLES[cardKey];
    return (
        <m.div
            aria-hidden
            data-material={cardToken}
            data-locked={locked || undefined}
            className="persona-backs pointer-events-none absolute inset-0"
            style={{ '--persona-metal': `var(--color-wrapped-${cardToken})` }}
            initial={fadeIn ? { opacity: 0 } : false}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.4, ease: 'easeOut' }}
        />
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
            style={{ '--persona-metal': `var(--color-wrapped-${cardToken})` }}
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
