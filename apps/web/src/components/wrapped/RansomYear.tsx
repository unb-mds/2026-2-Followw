import { m } from 'motion/react';

import { DIGIT_FONTS } from '#/components/wrapped/ransom-digits';
import { cn } from '#/lib/shadcn';

// cada dígito recortado de uma fonte e colado num papel verde, como bilhete de resgate
const DIGITS = [
    { font: DIGIT_FONTS.serif, tilt: '-rotate-6', paper: 'bg-wrapped-lime' },
    { font: DIGIT_FONTS.condensed, tilt: 'rotate-3', paper: 'bg-wrapped-tape' },
    { font: DIGIT_FONTS.mono, tilt: '-rotate-2', paper: 'bg-wrapped-mint' },
    { font: DIGIT_FONTS.italic, tilt: 'rotate-6', paper: 'bg-wrapped-lime' }
];

const SIZES = {
    card: ['h-8 sm:h-10', 'h-12 sm:h-14', 'h-6 sm:h-8', 'h-10 sm:h-12'],
    // pela largura do story (container), que no desktop é estreito mesmo com a janela larga
    story: [
        'h-12 @2xs:h-14 @md:h-24',
        'h-16 @2xs:h-22 @md:h-32',
        'h-10 @2xs:h-12 @md:h-20',
        'h-14 @2xs:h-18 @md:h-28'
    ]
};

/** Ano com cada dígito em SVG, sem depender das fontes; `delay` faz os papéis caírem um a um. */
export function RansomYear({
    year,
    size,
    delay,
    className
}: {
    year: number;
    size: keyof typeof SIZES;
    delay?: number;
    className?: string;
}) {
    return (
        <span className={cn('flex items-center', size === 'card' ? 'gap-1.5' : 'gap-3', className)}>
            <span className="sr-only">{year}</span>
            {String(year)
                .split('')
                .map((digit, index, digits) => {
                    const { font, tilt, paper } = DIGITS[index % DIGITS.length];
                    const [width, height, path] = font[Number(digit)];
                    return (
                        <m.span
                            key={digits.slice(0, index + 1).join('')}
                            aria-hidden
                            className="drop-shadow-lg"
                            initial={delay === undefined ? false : { opacity: 0, scale: 1.8 }}
                            animate={{ opacity: 1, scale: 1 }}
                            transition={{
                                type: 'spring',
                                bounce: 0.35,
                                visualDuration: 0.45,
                                delay: (delay ?? 0) + index * 0.15
                            }}
                        >
                            <span
                                className={cn(
                                    'block text-wrapped-ink transition-transform wrapped-torn group-hover:rotate-0',
                                    size === 'card' ? 'p-2' : 'p-3',
                                    tilt,
                                    paper
                                )}
                            >
                                <svg
                                    viewBox={`0 0 ${width} ${height}`}
                                    className={cn('w-auto fill-current', SIZES[size][index % 4])}
                                >
                                    <path d={path} />
                                </svg>
                            </span>
                        </m.span>
                    );
                })}
        </span>
    );
}
