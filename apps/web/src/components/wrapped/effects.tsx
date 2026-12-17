import { Heart, MapPin } from 'lucide-react';
import { animate, m, useMotionValue, useReducedMotion, useTransform } from 'motion/react';
import { Fragment, useEffect, useRef, useState } from 'react';

import { proxiedImage } from '#/lib/image-proxy';
import { cn } from '#/lib/shadcn';

const integer = (value: number) => Math.round(value).toLocaleString('pt-BR');
const pop = { type: 'spring', bounce: 0.45, visualDuration: 0.5 } as const;

/** Número que conta do zero até `value` depois de `delay` segundos. */
export function CountUp({
    value,
    delay = 0,
    duration = 1.4,
    format = integer
}: {
    value: number;
    delay?: number;
    duration?: number;
    format?: (value: number) => string;
}) {
    const count = useMotionValue(0);
    const text = useTransform(count, format);
    useEffect(() => {
        const controls = animate(count, value, { delay, duration, ease: [0.16, 1, 0.3, 1] });
        return () => controls.stop();
    }, [count, value, delay, duration]);
    return (
        <>
            <span className="sr-only">{format(value)}</span>
            <m.span aria-hidden className="tabular-nums">
                {text}
            </m.span>
        </>
    );
}

/** Palavras que sobem de trás de uma máscara, uma a uma. */
export function Words({
    text,
    delay = 0,
    className
}: {
    text: string;
    delay?: number;
    className?: string;
}) {
    return (
        <span className={cn('block', className)}>
            {text.split(' ').map((word, index, words) => (
                <Fragment key={words.slice(0, index + 1).join(' ')}>
                    {index > 0 && ' '}
                    <span className="inline-block overflow-hidden pb-1 align-bottom">
                        <m.span
                            className="inline-block"
                            initial={{ y: '110%', rotate: 6 }}
                            animate={{ y: 0, rotate: 0 }}
                            transition={{ ...pop, bounce: 0.25, delay: delay + index * 0.07 }}
                        >
                            {word}
                        </m.span>
                    </span>
                </Fragment>
            ))}
        </span>
    );
}

export function Rise({
    delay = 0,
    className,
    children
}: {
    delay?: number;
    className?: string;
    children: React.ReactNode;
}) {
    return (
        <m.div
            className={className}
            initial={{ opacity: 0, y: 40, filter: 'blur(8px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            transition={{ ...pop, bounce: 0.3, delay }}
        >
            {children}
        </m.div>
    );
}

export function Pop({
    delay = 0,
    rotate = -8,
    className,
    children
}: {
    delay?: number;
    rotate?: number;
    className?: string;
    children: React.ReactNode;
}) {
    return (
        <m.div
            className={className}
            initial={{ opacity: 0, scale: 0.3, rotate }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            transition={{ ...pop, delay }}
        >
            {children}
        </m.div>
    );
}

const tape = { type: 'spring', bounce: 0, visualDuration: 0.3 } as const;

/** Pedaço de fita adesiva verde, como a que prende os números da página 404. */
export function Tape({ className, delay = 0 }: { className?: string; delay?: number }) {
    return (
        <m.span
            aria-hidden
            className={cn(
                'pointer-events-none absolute z-10 h-6 w-16 origin-left bg-wrapped-tape/85 wrapped-tape',
                className
            )}
            initial={{ opacity: 0, scaleX: 0 }}
            animate={{ opacity: 1, scaleX: 1 }}
            transition={{ ...tape, delay }}
        />
    );
}

/** Folha de papel rasgado colada com fita, que cai no lugar como um cartaz. */
export function Paper({
    className,
    paperClassName,
    rotate = -2,
    delay = 0,
    tapes = 'top',
    children
}: {
    className?: string;
    paperClassName?: string;
    rotate?: number;
    delay?: number;
    tapes?: 'top' | 'corner' | 'none';
    children: React.ReactNode;
}) {
    return (
        <m.div
            className={cn('relative drop-shadow-lg', className)}
            initial={{ opacity: 0, scale: 1.25, rotate: rotate * 3 }}
            animate={{ opacity: 1, scale: 1, rotate }}
            transition={{ ...pop, bounce: 0.25, delay }}
        >
            <div className={cn('bg-wrapped-paper text-wrapped-ink wrapped-torn', paperClassName)}>
                {children}
            </div>
            {tapes === 'top' && (
                <>
                    <Tape className="-top-3 -left-4 -rotate-12" delay={delay + 0.3} />
                    <Tape className="-top-2 -right-5 rotate-12" delay={delay + 0.4} />
                </>
            )}
            {tapes === 'corner' && (
                <Tape className="-top-3 -left-4 -rotate-12" delay={delay + 0.3} />
            )}
        </m.div>
    );
}

/** Carimbo que bate no papel. */
export function Stamp({
    className,
    delay = 0,
    rotate = -8,
    children
}: {
    className?: string;
    delay?: number;
    rotate?: number;
    children: React.ReactNode;
}) {
    return (
        <m.span
            className={cn(
                'inline-block w-fit rounded-lg border-4 border-current px-3 py-1 text-sm font-black tracking-widest uppercase',
                className
            )}
            initial={{ opacity: 0, scale: 2.2, rotate: rotate - 12 }}
            animate={{ opacity: 1, scale: 1, rotate }}
            transition={{ type: 'spring', bounce: 0.2, visualDuration: 0.35, delay }}
        >
            {children}
        </m.span>
    );
}

const SCRIBBLES = {
    underline: { viewBox: '0 0 200 20', d: 'M3 12C40 4 88 16 132 8S190 6 197 10' },
    circle: {
        viewBox: '0 0 200 100',
        d: 'M150 10C104-2 22 10 8 50c-10 40 140 50 178 10C204 36 168 8 112 10'
    },
    arrow: { viewBox: '0 0 120 60', d: 'M6 52C30 14 70 8 112 20M94 8l18 12-14 14' }
};

/** Traço de caneta feito à mão, que se desenha sozinho. */
export function Scribble({
    shape,
    className,
    delay = 0
}: {
    shape: keyof typeof SCRIBBLES;
    className?: string;
    delay?: number;
}) {
    const { viewBox, d } = SCRIBBLES[shape];
    const length = useScreenLength(delay);
    const stroke = {
        d,
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 4,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        vectorEffect: 'non-scaling-stroke'
    } as const;
    // o span recebe os insets: um svg absoluto ignora o bottom e segue a proporção do viewBox
    return (
        <span aria-hidden className={cn('pointer-events-none absolute', className)}>
            <svg
                viewBox={viewBox}
                preserveAspectRatio="none"
                className="size-full overflow-visible"
            >
                {length.value == null ? (
                    <path ref={length.ref} {...stroke} opacity={0} />
                ) : (
                    <m.path
                        {...stroke}
                        strokeDasharray={`${length.value} ${length.value}`}
                        initial={{ strokeDashoffset: length.value }}
                        animate={{ strokeDashoffset: 0 }}
                        transition={{ duration: 0.7, ease: 'easeInOut' }}
                    />
                )}
            </svg>
        </span>
    );
}

/**
 * Comprimento do traço em pixels da tela. Com o non-scaling-stroke o tracejado é medido na tela,
 * então o pathLength normalizado erra e o traço surge pelas duas pontas.
 */
function useScreenLength(delay: number) {
    const ref = useRef<SVGPathElement>(null);
    const [value, setValue] = useState<number | null>(null);
    useEffect(() => {
        // mede só na hora de desenhar: antes disso o que está em volta ainda pode mudar de tamanho
        const timer = window.setTimeout(() => {
            const path = ref.current;
            const matrix = path?.getCTM?.();
            if (!path || !matrix) return;
            const total = path.getTotalLength();
            let sum = 0;
            let previous = path.getPointAtLength(0).matrixTransform(matrix);
            for (let step = 1; step <= 64; step++) {
                const point = path.getPointAtLength((total * step) / 64).matrixTransform(matrix);
                sum += Math.hypot(point.x - previous.x, point.y - previous.y);
                previous = point;
            }
            setValue(Math.ceil(sum) + 2);
        }, delay * 1000);
        return () => window.clearTimeout(timer);
    }, [delay]);
    return { ref, value };
}

// pilares do Minhocão (ICC) em perspectiva, do mais perto ao mais longe
const FINS = Array.from({ length: 16 }, (_, index) => {
    const x = (400 * (1 - 0.84 ** index)) / (1 - 0.84 ** 16);
    const width = 16 * 0.86 ** index;
    const top = 14 + (x / 400) * 40;
    return `${x},${top} ${x + width},${top} ${x + width},100 ${x},100`;
});

/** Silhueta da fachada do ICC, o Minhocão, com os pilares em fila. */
export function Minhocao({ className, delay = 0 }: { className?: string; delay?: number }) {
    return (
        <svg
            aria-hidden
            viewBox="0 0 400 100"
            preserveAspectRatio="none"
            className={cn('pointer-events-none absolute fill-current', className)}
        >
            <m.polygon
                points="0,0 400,48 400,54 0,14"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay }}
            />
            {FINS.map((points, index) => (
                <m.polygon
                    key={points}
                    points={points}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ delay: delay + 0.1 + index * 0.04 }}
                />
            ))}
        </svg>
    );
}

export const ICC_EXTERIOR = '/images/not-found/icc-exterior.webp';
export const ICC_CORRIDOR = '/images/not-found/icc-corredor.webp';
export const ICC_GARDEN = '/images/wrapped/icc-jardim.webp';

/** Foto do ICC em preto e branco com a borda rasgada, como na página 404. */
export function CampusPhoto({
    src,
    className,
    opacity = 1,
    delay = 0
}: {
    src: string;
    className?: string;
    opacity?: number;
    delay?: number;
}) {
    return (
        <m.img
            aria-hidden
            src={src}
            alt=""
            className={cn(
                'not-found-photo pointer-events-none absolute object-cover grayscale',
                className
            )}
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity, y: 0 }}
            transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1], delay }}
        />
    );
}

/** Faixa que rola sem fim, com os itens duplicados para emendar a volta. */
export function Marquee({
    items,
    reverse = false,
    duration = 16,
    itemClassName
}: {
    items: string[];
    reverse?: boolean;
    duration?: number;
    itemClassName?: string;
}) {
    const from = reverse ? '-50%' : '0%';
    const to = reverse ? '0%' : '-50%';
    return (
        <div aria-hidden className="-mx-7 flex overflow-hidden">
            <m.div
                className="flex w-max shrink-0"
                animate={{ x: [from, to] }}
                transition={{ duration, repeat: Infinity, ease: 'linear' }}
            >
                {[0, 1, 2, 3]
                    .flatMap((copy) => items.map((item) => ({ item, key: `${copy}:${item}` })))
                    .map(({ item, key }) => (
                        <span
                            key={key}
                            className={cn(
                                'mr-3 shrink-0 px-6 py-2 text-2xl font-black whitespace-nowrap wrapped-tape',
                                itemClassName
                            )}
                        >
                            {item}
                        </span>
                    ))}
            </m.div>
        </div>
    );
}

// picotes de papel, fita e cartaz
const CONFETTI = [
    'bg-wrapped-paper',
    'bg-wrapped-tape',
    'bg-wrapped-ink',
    'bg-wrapped-sky',
    'bg-wrapped-earth'
];

export function Confetti({ count = 28 }: { count?: number }) {
    return (
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
            {Array.from({ length: count }, (_, index) => {
                // posições pseudoaleatórias e estáveis entre renderizações
                const left = (index * 37) % 100;
                const size = 8 + ((index * 7) % 10);
                return (
                    <m.span
                        key={index}
                        className={cn(
                            'absolute -top-8 wrapped-torn',
                            CONFETTI[index % CONFETTI.length]
                        )}
                        style={{ left: `${left}%`, width: size, height: size * 1.6 }}
                        initial={{ y: 0, rotate: 0 }}
                        animate={{ y: '110vh', rotate: index % 2 ? 540 : -540, x: [0, 24, -24, 0] }}
                        transition={{
                            duration: 3.5 + (index % 5) * 0.5,
                            repeat: Infinity,
                            ease: 'linear',
                            delay: (index % 9) * 0.35
                        }}
                    />
                );
            })}
        </div>
    );
}

const HEARTS = ['fill-wrapped-red', 'fill-wrapped-red/70', 'fill-wrapped-red/45'];

export function FloatingHearts({ count = 18 }: { count?: number }) {
    const reduced = useReducedMotion();
    if (reduced) return null;
    return (
        <div
            aria-hidden
            data-testid="wrapped-floating-hearts"
            className="pointer-events-none absolute inset-0 overflow-hidden"
        >
            {Array.from({ length: count }, (_, index) => {
                // posições pseudoaleatórias e estáveis entre renderizações
                const left = (index * 41) % 100;
                const size = 14 + ((index * 11) % 22);
                const sway = 10 + (index % 4) * 6;
                return (
                    <m.span
                        key={index}
                        className="absolute -bottom-12"
                        style={{ left: `${left}%`, width: size, height: size }}
                        initial={{ y: 0, opacity: 0 }}
                        animate={{
                            y: '-115vh',
                            opacity: [0, 1, 1, 0],
                            x: index % 2 ? [0, sway, -sway, 0] : [0, -sway, sway, 0],
                            rotate: index % 2 ? [-12, 12, -12] : [12, -12, 12]
                        }}
                        transition={{
                            duration: 6 + (index % 5) * 1.2,
                            repeat: Infinity,
                            ease: 'linear',
                            delay: (index % 9) * 0.7
                        }}
                    >
                        <Heart
                            className={cn(
                                'size-full text-transparent',
                                HEARTS[index % HEARTS.length]
                            )}
                        />
                    </m.span>
                );
            })}
        </div>
    );
}

/** Foto de pessoa com iniciais quando não há foto. */
export function Portrait({
    name,
    photo,
    className
}: {
    name: string;
    photo: string | null;
    className?: string;
}) {
    const [failed, setFailed] = useState(false);
    const initials = name
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((word) => word[0])
        .join('');
    // as iniciais ficam por baixo e aparecem se a foto falhar
    return (
        <span
            aria-hidden
            className={cn(
                'relative flex shrink-0 items-center justify-center overflow-hidden bg-wrapped-ink/15 font-black',
                className
            )}
        >
            {initials}
            {photo && !failed && (
                <img
                    src={proxiedImage(photo)}
                    alt=""
                    className="absolute inset-0 size-full object-cover"
                    onError={() => setFailed(true)}
                />
            )}
        </span>
    );
}

const CALENDAR_CELLS = Array.from({ length: 49 }, (_, index) => ({
    index,
    weekday: index % 7,
    day: (index % 31) + 1
}));

const NO_WEEKDAYS: readonly number[] = [];

/** Folha quadriculada de calendário inclinada e em movimento suave no fundo do slide. */
export function CalendarGrid({
    highlightWeekdays = NO_WEEKDAYS
}: {
    highlightWeekdays?: readonly number[];
}) {
    const reduced = useReducedMotion();
    const highlighted = new Set(highlightWeekdays);
    return (
        <div
            aria-hidden
            data-testid="wrapped-calendar-grid"
            className="pointer-events-none absolute inset-0 overflow-hidden"
            style={{
                maskImage:
                    'radial-gradient(ellipse 72% 48% at 50% 50%, rgb(0 0 0 / 0.08) 0%, rgb(0 0 0 / 0.16) 52%, rgb(0 0 0 / 0.85) 82%, black 100%)',
                WebkitMaskImage:
                    'radial-gradient(ellipse 72% 48% at 50% 50%, rgb(0 0 0 / 0.08) 0%, rgb(0 0 0 / 0.16) 52%, rgb(0 0 0 / 0.85) 82%, black 100%)'
            }}
        >
            <m.div
                className="absolute -inset-28 grid grid-cols-7 grid-rows-7 border-t border-l border-wrapped-ink/12"
                style={{ rotate: -16 }}
                initial={{ opacity: 0 }}
                animate={
                    reduced
                        ? { opacity: 1 }
                        : { opacity: 1, x: [0, -36, 18, 0], y: [0, -28, 14, 0] }
                }
                transition={
                    reduced
                        ? { duration: 0.6 }
                        : {
                              opacity: { duration: 0.8 },
                              x: { duration: 24, repeat: Infinity, ease: 'easeInOut' },
                              y: { duration: 28, repeat: Infinity, ease: 'easeInOut' }
                          }
                }
            >
                {CALENDAR_CELLS.map(({ index, weekday, day }) => {
                    const active = highlighted.has(weekday);
                    return (
                        <div
                            key={index}
                            className={cn(
                                'border-r border-b border-wrapped-ink/10 p-2',
                                active && 'bg-wrapped-red/5'
                            )}
                        >
                            <span
                                className={cn(
                                    'text-xs font-medium tabular-nums',
                                    active ? 'text-wrapped-red/35' : 'text-wrapped-ink/25'
                                )}
                            >
                                {day}
                            </span>
                        </div>
                    );
                })}
            </m.div>
        </div>
    );
}

// some com o fundo no centro, onde fica o conteúdo do story
const FADE =
    'radial-gradient(ellipse 88% 46% at 50% 50%, rgb(0 0 0 / 0.03) 0%, rgb(0 0 0 / 0.08) 50%, rgb(0 0 0 / 0.6) 84%, rgb(0 0 0 / 0.85) 100%)';
const CENTER_FADE = { maskImage: FADE, WebkitMaskImage: FADE };

export interface BackdropSubjectCard {
    key: string;
    name: string;
    schedule?: string | null;
    room?: string | null;
}

/** Fileiras diagonais de cards no estilo Followw deslizando suavemente atrás do slide. */
export function SubjectCardsBackdrop({ items }: { items: readonly BackdropSubjectCard[] }) {
    const reduced = useReducedMotion();
    if (!items.length) return null;

    // 7 faixas alternando direção para preencher toda a tela inclinada sem buracos
    const rows = Array.from({ length: 7 }, (_, rowIndex) => {
        const offset = (rowIndex * 2) % items.length;
        const rotated = [...items.slice(offset), ...items.slice(0, offset)];
        // garante cards suficientes em cada metade do loop
        const repeatCount = Math.max(1, Math.ceil(4 / rotated.length));
        const base = Array.from({ length: repeatCount }, (__, pass) =>
            rotated.map((card) => ({ card, id: `${rowIndex}:${pass}:${card.key}` }))
        ).flat();
        return { rowIndex, reverse: rowIndex % 2 === 1, cards: base };
    });

    return (
        <div
            aria-hidden
            data-testid="wrapped-subject-cards-backdrop"
            className="pointer-events-none absolute inset-0 overflow-hidden opacity-75"
            style={CENTER_FADE}
        >
            <div
                className="absolute -inset-32 flex flex-col justify-center gap-4"
                style={{ transform: 'rotate(-16deg)' }}
            >
                {rows.map(({ rowIndex, reverse, cards }) => (
                    <div key={rowIndex} className="flex overflow-hidden">
                        <m.div
                            className="flex w-max shrink-0 gap-4"
                            animate={
                                reduced
                                    ? undefined
                                    : { x: reverse ? ['-50%', '0%'] : ['0%', '-50%'] }
                            }
                            transition={
                                reduced
                                    ? undefined
                                    : {
                                          duration: 72 + (rowIndex % 3) * 16,
                                          repeat: Infinity,
                                          ease: 'linear'
                                      }
                            }
                        >
                            {[0, 1].flatMap((copy) =>
                                cards.map(({ card, id }) => (
                                    <div
                                        key={`${copy}:${id}`}
                                        className="flex w-80 shrink-0 flex-col gap-1.5 rounded-2xl border border-white/10 bg-wrapped-black/25 px-5 py-4"
                                    >
                                        {card.schedule && (
                                            <span className="truncate text-xs text-white/40">
                                                {card.schedule}
                                            </span>
                                        )}
                                        <span className="truncate text-base font-bold tracking-tight text-white/75 uppercase">
                                            {card.name}
                                        </span>
                                        {card.room && (
                                            <span className="flex items-center gap-1.5 text-xs text-white/45">
                                                <MapPin
                                                    className="size-4 shrink-0 text-white/40"
                                                    aria-hidden
                                                />
                                                <span className="truncate">{card.room}</span>
                                            </span>
                                        )}
                                    </div>
                                ))
                            )}
                        </m.div>
                    </div>
                ))}
            </div>
        </div>
    );
}

const CHALK_NOTES = [
    'a² + b² = c²',
    'Prova dia 12!',
    '∫ f(x) dx',
    'Δ = b² − 4ac',
    'não cai na prova',
    'lim x→∞ 1/x = 0',
    'Trabalho em dupla',
    'sen²x + cos²x = 1',
    'O(n log n)',
    'Lista 3 → Moodle',
    'E = mc²',
    'chamada ✓',
    'P(A ∩ B)',
    'dúvidas? monitoria',
    'F = m · a',
    '∑ 1/n²'
];

/** Quadro negro com anotações em giz passando, apagadas no centro. */
const CHALK_SIZES = ['text-lg', 'text-2xl', 'text-xl', 'text-3xl', 'text-xl'];
const CHALK_TONES = ['text-white/45', 'text-white/30', 'text-white/55', 'text-white/25'];

export function ChalkboardBackdrop() {
    const reduced = useReducedMotion();
    const rows = Array.from({ length: 13 }, (_, rowIndex) => {
        const offset = (rowIndex * 7) % CHALK_NOTES.length;
        const notes = [...CHALK_NOTES.slice(offset), ...CHALK_NOTES.slice(0, offset)];
        return {
            rowIndex,
            notes: notes.slice(0, 9).map((note, index) => {
                // desordem pseudoaleatória e estável entre renderizações
                const seed = rowIndex * 31 + index * 17;
                return {
                    note,
                    size: CHALK_SIZES[seed % CHALK_SIZES.length],
                    tone: CHALK_TONES[(seed >> 1) % CHALK_TONES.length],
                    gap: 8 + ((seed * 13) % 56)
                };
            })
        };
    });

    return (
        <div
            aria-hidden
            data-testid="wrapped-chalkboard-backdrop"
            className="pointer-events-none absolute inset-0 overflow-hidden"
            style={CENTER_FADE}
        >
            <div
                className="absolute -inset-64 flex flex-col justify-center gap-2"
                style={{ transform: 'rotate(-15deg)' }}
            >
                {rows.map(({ rowIndex, notes }) => (
                    <div key={rowIndex} className="flex overflow-hidden py-3">
                        <m.div
                            className="flex w-max shrink-0 items-baseline"
                            animate={
                                reduced
                                    ? undefined
                                    : { x: rowIndex % 2 ? ['-50%', '0%'] : ['0%', '-50%'] }
                            }
                            transition={
                                reduced
                                    ? undefined
                                    : {
                                          duration: 45 + ((rowIndex * 7) % 5) * 9,
                                          repeat: Infinity,
                                          ease: 'linear'
                                      }
                            }
                        >
                            {[0, 1].flatMap((copy) =>
                                notes.map(({ note, size, tone, gap }) => (
                                    <span
                                        key={`${copy}:${note}`}
                                        className={cn(
                                            'shrink-0 font-wrapped-note whitespace-nowrap',
                                            size,
                                            tone
                                        )}
                                        style={{ marginRight: gap }}
                                    >
                                        {note}
                                    </span>
                                ))
                            )}
                        </m.div>
                    </div>
                ))}
            </div>
        </div>
    );
}
