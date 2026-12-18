import { type PersonaKey, previewPersona, type Wrapped } from '@followw/core/lib/wrapped.ts';
import { ChevronLeft, ChevronRight, LockKeyhole } from 'lucide-react';
import { m, useReducedMotion } from 'motion/react';
import {
    memo,
    type PointerEvent,
    useCallback,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState
} from 'react';

import rubyFlame from '#/assets/wrapped-ruby-flame.webp';
import { PERSONAS, PERSONA_STYLES, PersonaIcon, personaSrc } from '#/components/wrapped/PersonaArt';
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

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

const ambientOf = (key: PersonaKey) => {
    const { cardToken, ambientToken = cardToken } = PERSONA_STYLES[key];
    return ambientToken;
};
const AMBIENT_TOKENS = [...new Set(PERSONAS.map(ambientOf))];

const PREVIEW_CACHE = new Map<PersonaKey, Personality>();
function cachedPreview(key: PersonaKey) {
    let card = PREVIEW_CACHE.get(key);
    if (!card) {
        card = previewPersona(key);
        PREVIEW_CACHE.set(key, card);
    }
    return card;
}

let assetsPreloaded = false;
function preloadPersonaAssets() {
    if (assetsPreloaded || typeof Image === 'undefined') return;
    assetsPreloaded = true;
    for (const src of [rubyFlame, ...PERSONAS.map((key) => personaSrc(key, 'black'))]) {
        const img = new Image();
        img.src = src;
        void img.decode?.().catch(() => {});
    }
}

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
    const activeSlot = useRef<HTMLDivElement>(null);
    const drag = useRef<{ id: number; x: number; y: number } | null>(null);
    const offset = useRef(0);
    const reduced = useReducedMotion();

    useEffect(preloadPersonaAssets, []);

    const { earned, order } = useMemo(() => {
        const map = new Map(unlocked.map((card) => [card.key, card]));
        return {
            earned: map,
            order: [...map.keys(), ...PERSONAS.filter((key) => !map.has(key))]
        };
    }, [unlocked]);

    const index = order.indexOf(currentKey);
    const current = earned.get(currentKey) ?? cachedPreview(currentKey);
    const locked = !earned.has(currentKey);
    const ambientToken = ambientOf(currentKey);

    const clearLeaving = useCallback(() => setLeaving(null), []);

    function applyDrag(nextOffset: number, animate = false) {
        offset.current = nextOffset;
        const element = activeSlot.current;
        if (!element) return;
        element.style.transition = animate && !reduced ? 'transform 220ms ease-out' : 'none';
        element.style.transform = `translateX(${nextOffset}px) rotate(${nextOffset / 12}deg)`;
    }

    function resetDrag() {
        if (!drag.current) return;
        drag.current = null;
        applyDrag(0, true);
    }

    function turn(step: number) {
        const next = order[(index + step + order.length) % order.length];
        if (order.length < 2 || leaving) return resetDrag();

        const currentOffset = offset.current;
        const distance = stack.current?.offsetWidth ?? 260;
        drag.current = null;
        offset.current = 0;

        if (!reduced) {
            setLeaving({ card: current, locked, side: -step, offset: currentOffset, distance });
        }
        setBrowsedKey(next);
        onSelect?.(next);
    }

    const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
        if (leaving || !event.isPrimary || event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = {
            id: event.pointerId,
            x: event.clientX,
            y: event.clientY
        };
    };

    const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
        const start = drag.current;
        if (!start || start.id !== event.pointerId) return;
        const dx = event.clientX - start.x;
        if (Math.abs(event.clientY - start.y) > Math.max(8, Math.abs(dx))) return resetDrag();
        // com uma carta só, o arrasto resiste; com mais, segue o dedo
        applyDrag(order.length > 1 ? dx : Math.max(-18, Math.min(18, dx)));
    };

    const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
        const start = drag.current;
        if (!start || start.id !== event.pointerId) return;
        const dx = event.clientX - start.x;
        if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(event.clientY - start.y))
            turn(dx < 0 ? 1 : -1);
        else resetDrag();
    };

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
                                key={`back-${leaving.card.key}`}
                                cardKey={leaving.card.key}
                                locked={leaving.locked}
                            />
                        )}
                        <Backs
                            key={`back-${currentKey}`}
                            cardKey={currentKey}
                            locked={locked}
                            fadeIn={!!leaving}
                        />
                        <DeckCard
                            key={`card-${currentKey}`}
                            slotRef={activeSlot}
                            card={current}
                            locked={locked}
                            year={year}
                            reduced={!!reduced}
                            enterSide={leaving?.side}
                            onPointerDown={onPointerDown}
                            onPointerMove={onPointerMove}
                            onPointerUp={onPointerUp}
                            onPointerCancel={resetDrag}
                        />
                        {leaving && (
                            <DeckCard
                                key={`card-${leaving.card.key}`}
                                card={leaving.card}
                                locked={leaving.locked}
                                year={year}
                                reduced={!!reduced}
                                leaving={leaving}
                                onLeaveDone={clearLeaving}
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

const ENTER_ANIMATE = { scale: 1, x: 0, y: 0, rotate: 0, opacity: 1 } as const;
const ENTER_TRANSITION = {
    type: 'spring',
    duration: 0.55,
    bounce: 0.22,
    opacity: { duration: 0.2 }
} as const;

/** Carta na pilha: mantém o mesmo nó DOM ao sair, sem remontar nem rerasterizar o card. */
function DeckCard({
    slotRef,
    card,
    locked,
    year,
    reduced,
    enterSide,
    leaving,
    onLeaveDone,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel
}: {
    slotRef?: React.RefObject<HTMLDivElement | null>;
    card: Personality;
    locked: boolean;
    year: number;
    reduced: boolean;
    enterSide?: number;
    leaving?: Leaving;
    onLeaveDone?: () => void;
    onPointerDown?: (event: PointerEvent<HTMLDivElement>) => void;
    onPointerMove?: (event: PointerEvent<HTMLDivElement>) => void;
    onPointerUp?: (event: PointerEvent<HTMLDivElement>) => void;
    onPointerCancel?: () => void;
}) {
    const localRef = useRef<HTMLDivElement>(null);
    const [tucked, setTucked] = useState(false);

    const setRef = useCallback(
        (node: HTMLDivElement | null) => {
            localRef.current = node;
            if (slotRef) slotRef.current = node;
        },
        [slotRef]
    );

    // a carta que sai pela lateral volta para o fundo da pilha no mesmo nó DOM
    useIsomorphicLayoutEffect(() => {
        const element = localRef.current;
        if (!leaving || !element) return undefined;

        if (!tucked) {
            const exitX = leaving.side * Math.max(leaving.distance * 1.1, Math.abs(leaving.offset));
            element.style.transition = 'none';
            element.style.transform = `translateX(${leaving.offset}px) translateY(0px) rotate(${leaving.offset / 12}deg) scale(1)`;
            element.getBoundingClientRect();
            element.style.transition = 'transform 300ms cubic-bezier(0.32, 0.72, 0, 1)';
            element.style.transform = `translateX(${exitX}px) translateY(-18px) rotate(${leaving.side * 10}deg) scale(0.98)`;

            let done = false;
            const finish = () => {
                if (done) return;
                done = true;
                setTucked(true);
            };
            const onEnd = (event: TransitionEvent) => {
                if (event.target === element && event.propertyName === 'transform') finish();
            };
            element.addEventListener('transitionend', onEnd);
            const timer = setTimeout(finish, 340);
            return () => {
                element.removeEventListener('transitionend', onEnd);
                clearTimeout(timer);
            };
        }

        const back = leaving.side < 0 ? BACK_LEFT : BACK_RIGHT;
        element.style.transition = 'transform 400ms ease-in-out, opacity 200ms ease-in-out 300ms';
        element.style.transform = `translateX(${back.x}px) translateY(${back.y}px) rotate(${back.rotate}deg) scale(1)`;
        element.style.opacity = '0';

        let done = false;
        const finish = () => {
            if (done) return;
            done = true;
            onLeaveDone?.();
        };
        const onEnd = (event: TransitionEvent) => {
            if (event.target === element && event.propertyName === 'opacity') finish();
        };
        element.addEventListener('transitionend', onEnd);
        const timer = setTimeout(finish, 540);
        return () => {
            element.removeEventListener('transitionend', onEnd);
            clearTimeout(timer);
        };
    }, [leaving, onLeaveDone, tucked]);

    return (
        <div
            ref={setRef}
            aria-hidden={leaving ? true : undefined}
            aria-live={leaving ? undefined : 'polite'}
            aria-atomic={leaving ? undefined : 'true'}
            data-wrapped-control={leaving ? '' : undefined}
            className={cn(
                'absolute inset-0 will-change-transform',
                leaving
                    ? cn('pointer-events-none', tucked ? 'z-0' : 'z-10')
                    : 'z-10 cursor-grab active:cursor-grabbing'
            )}
            onPointerDown={leaving ? undefined : onPointerDown}
            onPointerMove={leaving ? undefined : onPointerMove}
            onPointerUp={leaving ? undefined : onPointerUp}
            onLostPointerCapture={leaving ? undefined : onPointerCancel}
            onPointerCancel={leaving ? undefined : onPointerCancel}
        >
            <m.div
                className="size-full"
                // a nova carta sobe da posição da carta de trás
                initial={
                    reduced
                        ? false
                        : enterSide != null
                          ? {
                                scale: 0.94,
                                x: -enterSide * 9,
                                y: 4,
                                rotate: -enterSide * 6,
                                opacity: 0
                            }
                          : { scale: 0.94, rotate: -5 }
                }
                animate={ENTER_ANIMATE}
                transition={ENTER_TRANSITION}
            >
                <Card card={card} locked={locked} year={year} />
            </m.div>
        </div>
    );
}

const Backs = memo(function Backs({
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
});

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
