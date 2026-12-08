import { animate, m, useMotionValue, useTransform } from 'motion/react';
import { Fragment, useEffect, useState } from 'react';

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

/** `CountUp` seguido do substantivo no singular ou plural. */
export function CountPlural({
    count,
    one,
    many,
    delay = 0
}: {
    count: number;
    one: string;
    many: string;
    delay?: number;
}) {
    return (
        <>
            <CountUp value={count} delay={delay} duration={1} /> {count === 1 ? one : many}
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

/** Mancha de cor desfocada que flutua pelo fundo. */
export function Blob({ className, delay = 0 }: { className?: string; delay?: number }) {
    return (
        <m.div
            aria-hidden
            className={cn('pointer-events-none absolute rounded-full blur-3xl', className)}
            initial={{ opacity: 0, scale: 0.4 }}
            animate={{
                opacity: 0.85,
                scale: [1, 1.3, 0.9, 1],
                x: [0, 40, -30, 0],
                y: [0, -30, 30, 0]
            }}
            transition={{
                opacity: { duration: 1, delay },
                default: { duration: 10, repeat: Infinity, ease: 'easeInOut', delay }
            }}
        />
    );
}

/** Camadas empilhadas em degraus, que ondulam como uma fita. */
export function Stairs({
    colors,
    className,
    steps = 8,
    offset = 16
}: {
    colors: string[];
    className?: string;
    steps?: number;
    offset?: number;
}) {
    return (
        <div aria-hidden className={cn('pointer-events-none absolute', className)}>
            {Array.from({ length: steps }, (_, index) => (
                <m.div
                    key={index}
                    className={cn('absolute inset-0 rounded-3xl', colors[index % colors.length])}
                    style={{ x: index * offset, y: index * offset }}
                    initial={{ opacity: 0, scale: 0.2 }}
                    animate={{ opacity: 1, scale: 1, rotate: [0, 5, 0] }}
                    transition={{
                        opacity: { delay: index * 0.06 },
                        scale: { ...pop, bounce: 0.3, delay: index * 0.06 },
                        rotate: {
                            duration: 4,
                            repeat: Infinity,
                            ease: 'easeInOut',
                            delay: index * 0.12
                        }
                    }}
                />
            ))}
        </div>
    );
}

const SPARKLE =
    'M12 0c.6 6.3 5.7 11.4 12 12-6.3.6-11.4 5.7-12 12-.6-6.3-5.7-11.4-12-12C6.3 11.4 11.4 6.3 12 0Z';

export function Sparkle({ className, delay = 0 }: { className?: string; delay?: number }) {
    return (
        <m.svg
            aria-hidden
            viewBox="0 0 24 24"
            className={cn('pointer-events-none absolute fill-current', className)}
            initial={{ opacity: 0, scale: 0 }}
            animate={{ opacity: 1, scale: [1, 0.6, 1], rotate: 360 }}
            transition={{
                opacity: { delay },
                scale: { duration: 2.4, repeat: Infinity, ease: 'easeInOut', delay },
                rotate: { duration: 14, repeat: Infinity, ease: 'linear' }
            }}
        >
            <path d={SPARKLE} />
        </m.svg>
    );
}

/** Ondas concêntricas que se expandem a partir do centro. */
export function Rings({ className }: { className?: string }) {
    return (
        <div aria-hidden className={cn('pointer-events-none absolute', className)}>
            {[0, 1, 2].map((index) => (
                <m.div
                    key={index}
                    className="absolute inset-0 rounded-full border-2 border-current"
                    initial={{ scale: 0.4, opacity: 0 }}
                    animate={{ scale: [0.4, 1.6], opacity: [0.6, 0] }}
                    transition={{
                        duration: 3.6,
                        repeat: Infinity,
                        ease: 'easeOut',
                        delay: index * 1.2
                    }}
                />
            ))}
        </div>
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
                                'mr-3 shrink-0 rounded-full px-5 py-2 text-2xl font-black whitespace-nowrap',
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

const CONFETTI = [
    'bg-wrapped-pink',
    'bg-wrapped-blue',
    'bg-wrapped-green',
    'bg-wrapped-violet',
    'bg-wrapped-red'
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
                            'absolute -top-8 rounded-sm',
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

/** Disco de vinil girando, com o selo no centro. */
export function Vinyl({
    className,
    labelClassName,
    duration = 5,
    children
}: {
    className?: string;
    labelClassName?: string;
    duration?: number;
    children?: React.ReactNode;
}) {
    return (
        <m.div
            aria-hidden
            className={cn(
                'relative aspect-square rounded-full bg-wrapped-ink shadow-2xl',
                className
            )}
            animate={{ rotate: 360 }}
            transition={{ duration, repeat: Infinity, ease: 'linear' }}
        >
            <svg viewBox="0 0 100 100" className="absolute inset-0 size-full">
                {[47, 43, 39, 35, 31, 27].map((radius) => (
                    <circle
                        key={radius}
                        cx="50"
                        cy="50"
                        r={radius}
                        fill="none"
                        className="stroke-white/10"
                        strokeWidth="0.6"
                    />
                ))}
                <path
                    d="M50 4 A46 46 0 0 1 92 32"
                    fill="none"
                    className="stroke-white/25"
                    strokeWidth="2"
                />
            </svg>
            <div
                className={cn(
                    'absolute inset-1/3 flex items-center justify-center rounded-full',
                    labelClassName
                )}
            >
                {children}
                <span className="absolute size-2 rounded-full bg-wrapped-ink" />
            </div>
        </m.div>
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
