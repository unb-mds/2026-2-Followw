import { useNavigate, Link } from '@tanstack/react-router';
import { ChevronLeft, ChevronRight, Loader2, Pause, Play, Share2, X } from 'lucide-react';
import {
    animate,
    AnimatePresence,
    m,
    useMotionValue,
    type AnimationPlaybackControls,
    type MotionValue,
    type Variants
} from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';

import { spring } from '#/lib/motion';
import { cn } from '#/lib/shadcn';
import { createStoryPng, shareImage } from '#/lib/wrapped-image';

export interface StoryControls {
    restart: () => void;
}

export interface Story {
    id: string;
    label: string;
    /** Nome do PNG compartilhado, sem extensão. */
    file: string;
    /** Milissegundos até avançar sozinha; `null` espera o toque. */
    duration: number | null;
    /** Segundos até as animações do story terminarem; sem valor, não há botão de compartilhar. */
    shareAfter?: number;
    /** Fundo claro: barras e botões em tinta escura. */
    light?: boolean;
    className: string;
    render: (controls: StoryControls) => React.ReactNode;
}

const HOLD_DELAY = 220;
const SHARE_DELAY = 1;

// A nova história abre num círculo a partir do lado tocado, sobre a anterior que recua.
const wipe: Variants = {
    enter: (direction: number) => ({
        clipPath: `circle(0% at ${direction < 0 ? 15 : 85}% 50%)`,
        zIndex: 2
    }),
    center: {
        clipPath: 'circle(150% at 50% 50%)',
        scale: 1,
        opacity: 1,
        zIndex: 2,
        transition: { duration: 0.75, ease: [0.65, 0, 0.35, 1] }
    },
    exit: {
        scale: 0.9,
        opacity: 0.3,
        zIndex: 1,
        transition: { duration: 0.75, ease: [0.65, 0, 0.35, 1] }
    }
};

const isControl = (target: EventTarget) =>
    target instanceof Element && target.closest('a, button') !== null;

export function WrappedPlayer({ stories }: { stories: Story[] }) {
    const navigate = useNavigate();
    const [{ index, direction, round }, setPosition] = useState({
        index: 0,
        direction: 1,
        round: 0
    });
    const [paused, setPaused] = useState(false);
    const [held, setHeld] = useState(false);
    const [hidden, setHidden] = useState(false);
    const [sharing, setSharing] = useState(false);
    const nodes = useRef(new Map<number, HTMLElement>());
    const progress = useMotionValue(0);
    const holdTimer = useRef<number | undefined>(undefined);
    const wasHeld = useRef(false);
    const story = stories[Math.min(index, stories.length - 1)];
    const last = stories.length - 1;

    const go = useCallback(
        (delta: number) =>
            setPosition((position) => {
                const next = Math.min(Math.max(position.index + delta, 0), last);
                if (next === position.index && delta > 0) return position;
                return { index: next, direction: delta, round: position.round + 1 };
            }),
        [last]
    );
    const restart = useCallback(
        () => setPosition((position) => ({ index: 0, direction: -1, round: position.round + 1 })),
        []
    );

    const next = useCallback(() => go(1), [go]);
    const stopped = paused || held || hidden || sharing;

    useEffect(() => {
        const onVisibility = () => setHidden(document.hidden);
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'ArrowRight') go(1);
            else if (event.key === 'ArrowLeft') go(-1);
            else if (event.key === 'Escape') void navigate({ to: '/' });
            else if (event.key === ' ') {
                event.preventDefault();
                setPaused((value) => !value);
            }
        };
        document.addEventListener('visibilitychange', onVisibility);
        window.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('visibilitychange', onVisibility);
            window.removeEventListener('keydown', onKey);
        };
    }, [go, navigate]);

    const release = () => {
        window.clearTimeout(holdTimer.current);
        setHeld(false);
    };

    const onPointerDown = (event: React.PointerEvent) => {
        if (isControl(event.target)) return;
        wasHeld.current = false;
        holdTimer.current = window.setTimeout(() => {
            wasHeld.current = true;
            setHeld(true);
        }, HOLD_DELAY);
    };

    const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
        if (isControl(event.target)) return;
        release();
        if (wasHeld.current) return;
        const { left, width } = event.currentTarget.getBoundingClientRect();
        go(event.clientX - left < width * 0.3 ? -1 : 1);
    };

    const tone = story.light ? 'text-wrapped-ink' : 'text-white';

    return (
        <div className="fixed inset-0 flex items-center justify-center gap-6 overflow-hidden bg-wrapped-ink">
            <div
                aria-hidden
                className={cn(
                    'absolute inset-0 scale-125 opacity-50 blur-3xl transition-colors duration-700',
                    story.className
                )}
            />
            <SideButton label="História anterior" onClick={() => go(-1)} disabled={index === 0}>
                <ChevronLeft />
            </SideButton>
            <section
                aria-roledescription="carrossel"
                aria-label="Followw Wrapped"
                className="relative h-full w-full touch-manipulation overflow-hidden select-none sm:aspect-9/16 sm:h-11/12 sm:w-auto sm:max-w-full sm:rounded-4xl sm:shadow-2xl"
                onPointerDown={onPointerDown}
                onPointerUp={onPointerUp}
                onPointerLeave={release}
                onPointerCancel={release}
                onContextMenu={(event) => event.preventDefault()}
            >
                <Timer
                    key={round}
                    duration={story.duration}
                    progress={progress}
                    stopped={stopped}
                    onDone={next}
                />
                <AnimatePresence custom={direction}>
                    <m.div
                        key={round}
                        ref={(node: HTMLDivElement | null) => {
                            if (node) nodes.current.set(round, node);
                            else nodes.current.delete(round);
                        }}
                        custom={direction}
                        variants={wipe}
                        initial="enter"
                        animate="center"
                        exit="exit"
                        className={cn('absolute inset-0 overflow-hidden', story.className)}
                        aria-roledescription="história"
                        aria-label={`${index + 1} de ${stories.length}: ${story.label}`}
                    >
                        {story.render({ restart })}
                        <div
                            aria-hidden
                            className="pointer-events-none absolute inset-0 z-20 wrapped-grain opacity-25"
                        />
                    </m.div>
                </AnimatePresence>
                {story.shareAfter != null && (
                    <ShareStory
                        key={round}
                        delay={story.shareAfter + SHARE_DELAY}
                        light={!!story.light}
                        filename={`${story.file}.png`}
                        capture={() => nodes.current.get(round)}
                        onSharing={setSharing}
                    />
                )}

                <header
                    className={cn(
                        'absolute inset-x-0 top-0 z-10 flex flex-col gap-3 px-4 pt-4 transition-colors duration-500',
                        tone
                    )}
                >
                    <div className="flex gap-1">
                        {stories.map((item, position) => (
                            <Segment
                                key={item.id}
                                progress={progress}
                                state={
                                    position < index
                                        ? 'done'
                                        : position === index
                                          ? 'current'
                                          : 'next'
                                }
                            />
                        ))}
                    </div>
                    <div className="flex items-center justify-between">
                        <span className="text-sm font-bold tracking-wide">Followw Wrapped</span>
                        <div className="flex items-center gap-1">
                            <button
                                type="button"
                                aria-label={paused ? 'Continuar' : 'Pausar'}
                                className="flex size-10 items-center justify-center rounded-full hover:bg-current/10 focus-visible:focus-ring"
                                onClick={() => setPaused((value) => !value)}
                            >
                                {paused ? (
                                    <Play className="size-5" />
                                ) : (
                                    <Pause className="size-5" />
                                )}
                            </button>
                            <Link
                                to="/"
                                aria-label="Fechar"
                                className="flex size-10 items-center justify-center rounded-full hover:bg-current/10 focus-visible:focus-ring"
                            >
                                <X className="size-6" />
                            </Link>
                        </div>
                    </div>
                </header>
            </section>
            <SideButton label="Próxima história" onClick={() => go(1)} disabled={index === last}>
                <ChevronRight />
            </SideButton>
        </div>
    );
}

/** Enche a barra da história atual e avança ao fim; remonta a cada troca de história. */
function Timer({
    duration,
    progress,
    stopped,
    onDone
}: {
    duration: number | null;
    progress: MotionValue<number>;
    stopped: boolean;
    onDone: () => void;
}) {
    const playback = useRef<AnimationPlaybackControls | null>(null);
    useEffect(() => {
        progress.set(0);
        const controls =
            duration == null
                ? null
                : animate(progress, 1, {
                      duration: duration / 1000,
                      ease: 'linear',
                      onComplete: onDone
                  });
        playback.current = controls;
        return () => controls?.stop();
    }, [duration, progress, onDone]);
    useEffect(() => {
        if (stopped) playback.current?.pause();
        else playback.current?.play();
    }, [stopped]);
    return null;
}

/** Pílula que sobe como a navegação do app depois que o story termina de animar. */
function ShareStory({
    delay,
    light,
    filename,
    capture,
    onSharing
}: {
    delay: number;
    light: boolean;
    filename: string;
    capture: () => HTMLElement | undefined;
    onSharing: (sharing: boolean) => void;
}) {
    const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
    const share = async () => {
        const node = capture();
        if (!node) return;
        setState('busy');
        onSharing(true);
        try {
            await shareImage(await createStoryPng(node, light), filename, 'Meu Followw Wrapped');
            setState('idle');
        } catch {
            setState('failed');
        } finally {
            onSharing(false);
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
            <button
                type="button"
                onClick={() => void share()}
                disabled={busy}
                className={cn(
                    'flex items-center gap-2 rounded-full px-6 py-3 font-bold shadow-xl transition-transform focus-visible:focus-ring active:scale-95 disabled:opacity-80',
                    light ? 'bg-wrapped-ink text-white' : 'bg-white text-wrapped-ink'
                )}
            >
                {busy ? <Loader2 className="size-4 animate-spin" /> : <Share2 className="size-4" />}
                {busy ? 'Gerando imagem…' : state === 'failed' ? 'Tentar de novo' : 'Compartilhar'}
            </button>
        </m.div>
    );
}

function Segment({
    progress,
    state
}: {
    progress: MotionValue<number>;
    state: 'done' | 'current' | 'next';
}) {
    return (
        <div className="h-1 flex-1 overflow-hidden rounded-full bg-current/30">
            <m.div
                className="h-full origin-left bg-current"
                style={{ scaleX: state === 'current' ? progress : state === 'done' ? 1 : 0 }}
            />
        </div>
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
            className="relative z-10 hidden size-12 shrink-0 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur transition hover:bg-white/25 focus-visible:focus-ring disabled:opacity-0 sm:flex"
        >
            {children}
        </button>
    );
}
