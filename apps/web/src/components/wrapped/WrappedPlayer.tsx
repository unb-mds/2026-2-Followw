import { Link, useNavigate } from '@tanstack/react-router';
import { ChevronDown, ChevronLeft, ChevronUp, Loader2, Share2 } from 'lucide-react';
import { m } from 'motion/react';
import { type TouchEvent, useCallback, useEffect, useRef, useState } from 'react';

import { useCardTransition } from '#/components/wrapped/card-transition';
import { spring } from '#/lib/motion';
import { cn } from '#/lib/shadcn';
import { createStoryPng, shareImage } from '#/lib/wrapped-image';

export interface StoryControls {
    restart: () => void;
    introFinished?: boolean;
}

export interface Story {
    id: string;
    label: string;
    /** Nome do PNG compartilhado, sem extensão. */
    file: string;
    /** Duração da introdução que o primeiro avanço pode pular, em milissegundos. */
    introMs?: number;
    /** Segundos até as animações do story terminarem; sem valor, não há botão de compartilhar. */
    shareAfter?: number;
    /** Esconde o botão de compartilhar mesmo com `shareAfter`. */
    shareDisabled?: boolean;
    /** Fundo claro: textos e botões em tinta escura. */
    light?: boolean;
    className: string;
    render: (controls: StoryControls) => React.ReactNode;
}

const SHARE_DELAY = 1;
const WHEEL_GESTURE_GAP_MS = 160;
const SCROLL_SETTLE_MS = 600;
const NEXT_KEYS = new Set(['ArrowDown', 'ArrowRight', 'PageDown']);
const PREVIOUS_KEYS = new Set(['ArrowUp', 'ArrowLeft', 'PageUp']);
const HORIZONTAL_KEYS = new Set(['ArrowLeft', 'ArrowRight']);
const VERTICAL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown']);

function canScrollVertically(element: HTMLElement, delta: 1 | -1) {
    if (element.scrollHeight <= element.clientHeight) return false;
    return delta > 0
        ? element.scrollTop + element.clientHeight < element.scrollHeight - 1
        : element.scrollTop > 1;
}

interface Position {
    active: number;
    /** O story que está saindo continua montado até a rolagem assentar. */
    previous: number | null;
    /** Quantas vezes cada story entrou (por id): remonta o conteúdo para as animações tocarem de novo. */
    visits: Record<string, number>;
    introFinished: boolean;
    previousIntroFinished: boolean;
}

/**
 * Feed vertical como o dos reels: cada story ocupa a tela e encaixa ao rolar.
 * `startDelay` segura as animações do primeiro story enquanto o slide de entrada acontece.
 */
export function WrappedPlayer({
    stories,
    startDelay = 0
}: {
    stories: Story[];
    startDelay?: number;
}) {
    const navigate = useNavigate();
    const closeTransition = useCardTransition('close');
    const [started, setStarted] = useState(startDelay <= 0);
    useEffect(() => {
        if (started) return undefined;
        const timer = setTimeout(() => setStarted(true), startDelay);
        return () => clearTimeout(timer);
    }, [started, startDelay]);
    const feed = useRef<HTMLElement>(null);
    // índice de uma rolagem pedida por botão ou teclado, até a rolagem chegar lá
    const target = useRef<number | null>(null);
    const skippedWheelAt = useRef(-Infinity);
    const touch = useRef<{ x: number; y: number; skipped: boolean } | null>(null);
    const [{ active, previous, visits, introFinished, previousIntroFinished }, setPosition] =
        useState<Position>(() => ({
            active: 0,
            previous: null,
            introFinished: false,
            previousIntroFinished: false,
            visits: {}
        }));
    const last = stories.length - 1;
    const activeIndex = Math.min(active, last);
    const story = stories[activeIndex];
    const visit = visits[story.id] ?? 0;
    const introPending = story.introMs != null && !introFinished;

    const finishIntro = useCallback(() => {
        setPosition((position) =>
            position.active === activeIndex &&
            (position.visits[story.id] ?? 0) === visit &&
            !position.introFinished
                ? { ...position, introFinished: true }
                : position
        );
    }, [activeIndex, story.id, visit]);

    useEffect(() => {
        if (!introPending) return undefined;
        const timer = setTimeout(finishIntro, story.introMs);
        return () => clearTimeout(timer);
    }, [finishIntro, introPending, story.introMs]);

    const skipIntro = useCallback(() => {
        finishIntro();
        target.current = null;
        const element = feed.current;
        element?.scrollTo({ top: activeIndex * element.clientHeight, behavior: 'instant' });
    }, [activeIndex, finishIntro]);

    const show = useCallback(
        (index: number) => {
            const nextId = stories[index]?.id;
            setPosition((position) =>
                index === position.active
                    ? position
                    : {
                          active: index,
                          previous: position.active,
                          introFinished: false,
                          previousIntroFinished: position.introFinished,
                          visits:
                              nextId == null
                                  ? position.visits
                                  : {
                                        ...position.visits,
                                        [nextId]: (position.visits[nextId] ?? 0) + 1
                                    }
                      }
            );
        },
        [stories]
    );

    // desmonta o story anterior assim que a rolagem assentar
    useEffect(() => {
        if (previous === null) return undefined;
        const element = feed.current;
        const clear = () => {
            target.current = null;
            setPosition((position) =>
                position.previous === null ? position : { ...position, previous: null }
            );
        };
        const timer = setTimeout(clear, SCROLL_SETTLE_MS);
        element?.addEventListener('scrollend', clear, { once: true });
        return () => {
            clearTimeout(timer);
            element?.removeEventListener('scrollend', clear);
        };
    }, [previous]);

    const scrollTo = useCallback(
        (index: number) => {
            const next = Math.min(Math.max(index, 0), last);
            const element = feed.current;
            const desiredTop = element ? next * element.clientHeight : 0;
            if (
                next === activeIndex &&
                (!element || Math.abs(element.scrollTop - desiredTop) < 1)
            ) {
                target.current = null;
                return;
            }
            target.current = next;
            show(next);
            element?.scrollTo({ top: desiredTop, behavior: 'smooth' });
        },
        [activeIndex, last, show]
    );
    const go = useCallback(
        (delta: number) => {
            if (delta > 0 && introPending) skipIntro();
            else scrollTo(activeIndex + delta);
        },
        [activeIndex, introPending, scrollTo, skipIntro]
    );
    const restart = useCallback(() => scrollTo(0), [scrollTo]);

    // a rolagem do usuário cancela a que foi pedida por botão ou teclado
    const cancelTarget = () => {
        target.current = null;
    };

    const startTouch = (event: TouchEvent<HTMLElement>) => {
        cancelTarget();
        const point = event.touches[0];
        touch.current = point ? { x: point.clientX, y: point.clientY, skipped: false } : null;
    };

    useEffect(() => {
        const element = feed.current;
        if (!element) return undefined;

        const onWheel = (event: WheelEvent) => {
            if (event.deltaY <= 0 || event.ctrlKey) return;
            const sameGesture = event.timeStamp - skippedWheelAt.current < WHEEL_GESTURE_GAP_MS;
            if (!introPending && !sameGesture) return;
            event.preventDefault();
            skippedWheelAt.current = event.timeStamp;
            if (introPending) skipIntro();
        };

        const onTouchMove = (event: globalThis.TouchEvent) => {
            const start = touch.current;
            const point = event.touches[0];
            if (!start || !point || event.touches.length !== 1) return;
            if (start.skipped) {
                event.preventDefault();
                return;
            }
            const vertical = start.y - point.clientY;
            if (introPending && vertical > Math.max(8, Math.abs(start.x - point.clientX))) {
                event.preventDefault();
                start.skipped = true;
                skipIntro();
            }
        };

        element.addEventListener('wheel', onWheel, { passive: false });
        element.addEventListener('touchmove', onTouchMove, { passive: false });
        return () => {
            element.removeEventListener('wheel', onWheel);
            element.removeEventListener('touchmove', onTouchMove);
        };
    }, [introPending, skipIntro]);

    const onScroll = () => {
        const element = feed.current;
        if (!element?.clientHeight) return;
        const index = Math.min(Math.round(element.scrollTop / element.clientHeight), last);
        if (target.current != null) {
            if (index === target.current) target.current = null;
            return;
        }
        if (index > activeIndex && introPending) skipIntro();
        else show(index);
    };

    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (event.metaKey || event.ctrlKey || event.altKey) return;
            // dentro de um diálogo, as teclas são dele (ex.: Esc fecha a confirmação)
            if (event.target instanceof Element && event.target.closest('[role="alertdialog"]'))
                return;
            // não sequestra setas horizontais no baralho de personalidades nem verticais em listas roláveis
            if (HORIZONTAL_KEYS.has(event.key) && story.id === 'persona') return;
            if (VERTICAL_KEYS.has(event.key) && event.target instanceof Element) {
                const control = event.target.closest<HTMLElement>('[data-wrapped-control]');
                const delta = NEXT_KEYS.has(event.key) ? 1 : -1;
                if (control && canScrollVertically(control, delta)) return;
            }
            if (NEXT_KEYS.has(event.key)) go(1);
            else if (PREVIOUS_KEYS.has(event.key)) go(-1);
            else if (event.key === 'Escape')
                void navigate({ to: '/', viewTransition: closeTransition });
            else return;
            event.preventDefault();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [closeTransition, go, navigate, story.id]);

    const tone = story.light ? 'text-wrapped-ink' : 'text-white';

    return (
        <div className="fixed inset-0 flex items-center justify-center gap-6 overflow-hidden bg-wrapped-ink">
            <div
                aria-hidden
                className={cn(
                    'absolute inset-0 scale-125 opacity-50 blur-3xl transition-colors duration-700 max-sm:hidden',
                    story.className
                )}
            />
            <div className="relative h-full w-full overflow-hidden sm:aspect-9/16 sm:h-11/12 sm:w-auto sm:max-w-full sm:rounded-4xl sm:shadow-2xl">
                <section
                    ref={feed}
                    role="feed"
                    aria-label="Followw Wrapped"
                    onWheel={cancelTarget}
                    onTouchStart={startTouch}
                    onScroll={onScroll}
                    className="no-scrollbar h-full snap-y snap-mandatory overflow-y-auto overscroll-contain"
                >
                    {stories.map((item, index) => (
                        <Slide
                            key={item.id}
                            story={item}
                            index={index}
                            count={stories.length}
                            current={index === activeIndex}
                            mounted={started && (index === activeIndex || index === previous)}
                            visit={visits[item.id] ?? 0}
                            introFinished={
                                index === activeIndex ? introFinished : previousIntroFinished
                            }
                            restart={restart}
                        />
                    ))}
                </section>

                <header
                    className={cn(
                        'pointer-events-none absolute inset-x-0 top-0 z-30 flex items-center px-2 pt-2 transition-colors duration-500',
                        tone
                    )}
                >
                    <Link
                        to="/"
                        viewTransition={closeTransition}
                        aria-label="Voltar"
                        className="pointer-events-auto flex size-10 items-center justify-center rounded-full hover:bg-current/10 focus-visible:focus-ring"
                    >
                        <ChevronLeft className="size-6" />
                    </Link>
                    <span className="absolute left-1/2 -translate-x-1/2 text-sm font-bold tracking-wide whitespace-nowrap">
                        followw.app/wrapped
                    </span>
                </header>
                <Dots count={stories.length} active={activeIndex} tone={tone} />
            </div>
            <div className="relative z-10 hidden flex-col gap-3 sm:flex">
                <SideButton
                    label="História anterior"
                    onClick={() => go(-1)}
                    disabled={activeIndex === 0}
                >
                    <ChevronUp />
                </SideButton>
                <SideButton
                    label="Próxima história"
                    onClick={() => go(1)}
                    disabled={activeIndex === last}
                >
                    <ChevronDown />
                </SideButton>
            </div>
        </div>
    );
}

/** Um story do feed: o conteúdo só fica montado enquanto está na tela. */
function Slide({
    story,
    index,
    count,
    current,
    mounted,
    visit,
    introFinished,
    restart
}: {
    story: Story;
    index: number;
    count: number;
    current: boolean;
    mounted: boolean;
    visit: number;
    introFinished: boolean;
    restart: () => void;
}) {
    const content = useRef<HTMLDivElement>(null);
    return (
        <article
            aria-posinset={index + 1}
            aria-setsize={count}
            aria-label={story.label}
            aria-current={current ? 'true' : undefined}
            inert={!current}
            className={cn(
                'relative h-full w-full snap-start snap-always overflow-hidden',
                story.className
            )}
        >
            {mounted && (
                <div
                    key={`content-${visit}`}
                    ref={content}
                    className={cn('absolute inset-0', story.className)}
                >
                    {story.render({ restart, introFinished })}
                    <div
                        aria-hidden
                        className="pointer-events-none absolute inset-0 z-20 wrapped-grain opacity-25"
                    />
                </div>
            )}
            {mounted &&
                current &&
                (story.introMs == null || introFinished) &&
                story.shareAfter != null &&
                !story.shareDisabled && (
                    <ShareStory
                        key={`share-${visit}`}
                        delay={story.shareAfter + SHARE_DELAY}
                        light={!!story.light}
                        filename={`${story.file}.png`}
                        capture={() => content.current ?? undefined}
                    />
                )}
            {mounted && current && index === 0 && count > 1 && <ScrollHint light={!!story.light} />}
        </article>
    );
}

/** Posição no feed, na lateral direita: o story atual vira um traço mais longo. */
function Dots({ count, active, tone }: { count: number; active: number; tone: string }) {
    return (
        <div
            aria-hidden
            className={cn(
                'pointer-events-none absolute top-1/2 right-2 z-30 flex -translate-y-1/2 flex-col gap-1 transition-colors duration-500',
                tone
            )}
        >
            {Array.from({ length: count }, (_, index) => (
                <span
                    // a posição é a identidade do ponto
                    key={index}
                    className={cn(
                        'w-1 rounded-full bg-current transition-all duration-300',
                        index === active ? 'h-4 opacity-100' : 'h-1 opacity-40'
                    )}
                />
            ))}
        </div>
    );
}

/** Convite para rolar, só no primeiro story; entra depois da abertura animar. */
function ScrollHint({ light }: { light: boolean }) {
    return (
        <div
            aria-hidden
            className={cn(
                'pointer-events-none absolute inset-x-0 bottom-8 z-20 flex animate-hint flex-col items-center text-sm font-bold transition-opacity delay-2500 duration-500 starting:opacity-0',
                light ? 'text-wrapped-ink' : 'text-white'
            )}
        >
            <ChevronUp className="size-6" />
            Deslize para cima
        </div>
    );
}

/** Pílula compacta que sobe depois que o story termina de animar. */
function ShareStory({
    delay,
    light,
    filename,
    capture
}: {
    delay: number;
    light: boolean;
    filename: string;
    capture: () => HTMLElement | undefined;
}) {
    const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
    const share = async () => {
        const node = capture();
        if (!node) return;
        setState('busy');
        try {
            await shareImage(await createStoryPng(node, light), filename, 'Meu Followw Wrapped');
            setState('idle');
        } catch {
            setState('failed');
        }
    };
    const busy = state === 'busy';
    return (
        <m.div
            className="absolute inset-x-0 bottom-8 z-20 flex justify-center"
            initial={{ y: 120 }}
            animate={{ y: 0 }}
            transition={{ ...spring, delay }}
        >
            <div className="animate-hint">
                <button
                    type="button"
                    onClick={() => void share()}
                    disabled={busy}
                    className={cn(
                        'flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-bold shadow-xl transition-transform focus-visible:focus-ring active:scale-95 disabled:opacity-80',
                        light ? 'bg-wrapped-ink text-white' : 'bg-white text-wrapped-ink'
                    )}
                >
                    {busy ? (
                        <Loader2 className="size-4 animate-spin" />
                    ) : (
                        <Share2 className="size-4" />
                    )}
                    {busy
                        ? 'Gerando imagem…'
                        : state === 'failed'
                          ? 'Tentar de novo'
                          : 'Compartilhar'}
                </button>
            </div>
        </m.div>
    );
}

function SideButton({
    label,
    onClick,
    disabled,
    children
}: {
    label: string;
    onClick: () => void;
    disabled: boolean;
    children: React.ReactNode;
}) {
    return (
        <button
            type="button"
            aria-label={label}
            onClick={onClick}
            disabled={disabled}
            className="flex size-12 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur transition hover:bg-white/25 focus-visible:focus-ring disabled:opacity-30"
        >
            {children}
        </button>
    );
}
