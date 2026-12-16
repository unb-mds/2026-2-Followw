import { m } from 'motion/react';

import { cn } from '#/lib/shadcn';

/** Um traço do desenho; `fill` é a classe de cor do preenchimento, quando há. */
type Stroke = { d: string; fill?: string; transform?: string };
type Sketch = {
    viewBox: string;
    strokes: Stroke[];
    label?: { x: number; y: number; size: number; text: string };
};

const circle = (cx: number, cy: number, r: number) =>
    `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0Z`;

const rect = (x: number, y: number, width: number, height: number) =>
    `M${x} ${y}h${width}v${height}h${-width}Z`;

const heart = (x: number, y: number, r: number) => {
    const p = (px: number, py: number) => `${x + px * r} ${y + py * r}`;
    return `M${p(0, 1)}C${p(-1.2, 0.2)} ${p(-1, -1)} ${p(0, -0.4)}C${p(1, -1)} ${p(1.2, 0.2)} ${p(0, 1)}Z`;
};

const waves = (y: number) =>
    `M0 ${y}Q12 ${y - 6} 25 ${y}${Array.from({ length: 7 }, (_, index) => `T${50 + index * 25} ${y}`).join('')}`;

// as ondas do telhado do Beijódromo, em sheds
const SHEDS = `M16 74${Array.from({ length: 7 }, (_, index) => `Q${28 + index * 24} 52 ${40 + index * 24} 74`).join('')}`;

// os espinhos dentro do caroço do pequi
const SPINES = Array.from({ length: 12 }, (_, index) => {
    const angle = (index / 12) * Math.PI * 2;
    const point = (r: number) =>
        `${(60 + Math.cos(angle) * r).toFixed(1)} ${(68 + Math.sin(angle) * r).toFixed(1)}`;
    return `M${point(6)}L${point(11)}`;
}).join('');

const CAPYBARA = [
    {
        d: 'M14 54Q10 30 36 24L70 22Q84 14 98 22Q110 28 108 40Q106 48 96 48L90 50Q86 62 76 62L30 62Q16 62 14 54Z',
        fill: 'fill-wrapped-earth'
    },
    { d: 'M86 19Q88 12 94 16' },
    { d: circle(98, 30, 1.5), fill: 'fill-current' },
    { d: 'M104 41L108 39' },
    { d: 'M28 62L28 72M42 62L42 72M70 62L70 72M82 60L82 72' }
];

const placed = (strokes: Stroke[], transform: string) =>
    strokes.map((stroke) => ({ ...stroke, transform }));

const PALM_TIPS = [
    [116, 50],
    [122, 34],
    [136, 24],
    [154, 20],
    [170, 26],
    [184, 38],
    [190, 54]
];

export const LANDMARKS = {
    /** O Plano Piloto de Brasília, com a UnB marcada perto do lago. */
    planoPiloto: {
        viewBox: '0 0 200 140',
        strokes: [
            { d: 'M14 72Q100 66 178 70' },
            { d: 'M118 4Q62 70 120 136' },
            { d: 'M168 4Q150 30 172 46Q196 62 184 84Q170 104 190 120Q198 128 192 138' },
            { d: 'M174 64L188 70L174 76Z' },
            {
                d: 'M150 48C144 40 142 36 142 32A8 8 0 1 1 158 32C158 36 156 40 150 48Z',
                fill: 'fill-wrapped-earth'
            }
        ]
    },
    /** A Biblioteca Central dos Estudantes, a BCE, com as lajes em balanço. */
    bce: {
        viewBox: '0 0 200 120',
        strokes: [
            { d: 'M4 112L196 112' },
            { d: 'M40 112L40 84L160 84L160 112' },
            { d: 'M26 84L30 60L170 60L174 84Z' },
            { d: 'M14 60L20 34L180 34L186 60Z' },
            { d: 'M20 34L28 24L172 24L180 34' },
            {
                d: Array.from(
                    { length: 7 },
                    (_, index) => `M${40 + index * 20} 37L${40 + index * 20} 57`
                ).join('')
            },
            { d: 'M88 112L88 96L112 96L112 112' }
        ]
    },
    /** O prédio da Reitoria, de concreto sobre pilotis, com a rampa. */
    reitoria: {
        viewBox: '0 0 200 120',
        strokes: [
            { d: 'M4 112L196 112' },
            { d: rect(12, 34, 176, 6) },
            { d: rect(20, 40, 160, 40) },
            {
                d: `M20 60L180 60${Array.from({ length: 9 }, (_, index) => `M${36 + index * 16} 40L${36 + index * 16} 80`).join('')}`
            },
            { d: 'M30 80L30 112M70 80L70 112M110 80L110 112M150 80L150 112' },
            { d: 'M118 112L176 92L196 92' }
        ]
    },
    /** O 110, o ônibus que liga a Rodoviária ao campus. */
    onibus: {
        // sem chão: quem usa desenha o chão fixo enquanto o ônibus anda
        viewBox: '0 0 200 110',
        strokes: [
            { d: 'M12 86L12 26Q12 14 24 14L176 14Q190 14 190 28L190 86Z' },
            { d: 'M12 30L190 30M12 70L146 70' },
            { d: [22, 54, 86, 118].map((x) => rect(x, 36, 26, 22)).join('') },
            { d: 'M150 86L150 36L164 36L164 86' },
            { d: rect(170, 36, 14, 28) },
            { d: `${circle(46, 88, 11)}${circle(160, 88, 11)}`, fill: 'fill-current' }
        ],
        label: { x: 64, y: 26, size: 11, text: '110 · UnB' }
    },
    /** O Lago Paranoá com os arcos da Ponte JK. */
    lago: {
        viewBox: '0 0 200 100',
        strokes: [
            { d: 'M4 62L196 62' },
            { d: 'M14 62Q46 8 80 62M62 62Q96 8 130 62M112 62Q146 8 180 62' },
            { d: waves(76) },
            { d: waves(90) }
        ]
    },
    /** A bandeja do RU, o bandejão. */
    bandejao: {
        viewBox: '0 0 200 130',
        strokes: [
            {
                d: 'M10 20Q10 10 20 10L180 10Q190 10 190 20L190 110Q190 120 180 120L20 120Q10 120 10 110Z'
            },
            { d: `${rect(22, 22, 44, 30)}${rect(74, 22, 44, 30)}` },
            { d: rect(22, 62, 96, 48) },
            { d: rect(128, 22, 50, 52) },
            { d: circle(153, 96, 14), fill: 'fill-wrapped-ipe' },
            { d: 'M32 84q10 -8 20 0t20 0t20 0t20 0' }
        ]
    },
    /** Um pequi aberto: cuidado com o espinho. */
    pequi: {
        viewBox: '0 0 120 120',
        strokes: [
            { d: 'M60 28Q58 16 64 8' },
            { d: 'M63 14Q86 2 100 14Q84 24 63 14Z', fill: 'fill-wrapped-mint' },
            { d: circle(60, 68, 40) },
            { d: circle(60, 68, 26), fill: 'fill-wrapped-ipe' },
            { d: circle(60, 68, 12) },
            { d: SPINES }
        ]
    },
    /** Uma carteira universitária vazia, de braço para escrever, esperando quem faltou. */
    carteira: {
        viewBox: '0 0 120 120',
        strokes: [
            { d: 'M8 110L112 110' },
            { d: 'M24 18L40 16L46 62L30 64Z', fill: 'fill-wrapped-ipe' },
            { d: rect(28, 66, 50, 7) },
            { d: 'M34 73L28 110M72 73L78 110M34 92L72 92' },
            { d: 'M74 66L88 46' },
            { d: 'M68 42L108 36L110 45L70 51Z', fill: 'fill-wrapped-ipe' }
        ]
    },
    /** Um ipê-roxo florido, das secas de Brasília. */
    ipe: {
        viewBox: '0 0 200 160',
        strokes: [
            { d: 'M20 152L180 152' },
            { d: 'M100 152Q96 120 102 96Q106 80 98 64' },
            {
                d: 'M102 96Q130 80 150 60M100 100Q72 86 52 66M98 64Q90 48 96 30M98 70Q118 52 124 36'
            },
            {
                d: [
                    circle(150, 52, 18),
                    circle(52, 58, 18),
                    circle(96, 26, 16),
                    circle(126, 30, 14),
                    circle(72, 40, 12),
                    circle(172, 72, 10),
                    circle(30, 76, 10)
                ].join(''),
                fill: 'fill-wrapped-lilac'
            }
        ]
    },
    /** O Memorial Darcy Ribeiro, o Beijódromo, com o telhado em ondas. */
    beijodromo: {
        viewBox: '0 0 200 120',
        strokes: [
            { d: 'M4 108L196 108' },
            { d: 'M24 108L24 74L176 74L176 108M24 86L176 86' },
            { d: SHEDS },
            { d: 'M90 108L90 92L110 92L110 108' },
            {
                d: `${heart(100, 30, 12)}${heart(68, 42, 8)}${heart(134, 20, 9)}`,
                fill: 'fill-wrapped-paper'
            }
        ]
    },
    /** Uma família de capivaras, vizinhas do campus à beira do lago. */
    capivaras: {
        viewBox: '0 0 260 90',
        strokes: [
            { d: 'M0 76L260 76' },
            ...placed(CAPYBARA, 'translate(0 4)'),
            ...placed(CAPYBARA, 'translate(112 18.4) scale(0.8)'),
            ...placed(CAPYBARA, 'translate(200 36.4) scale(0.55)')
        ]
    },
    /** Uma árvore torta do cerrado e um buriti. */
    cerrado: {
        viewBox: '0 0 200 160',
        strokes: [
            { d: 'M10 150L190 150M22 150L26 140M30 150L32 142M88 150L92 140M96 150L98 143' },
            { d: 'M58 150Q50 124 64 108Q78 94 64 76' },
            { d: 'M64 108Q90 104 98 88Q104 76 122 74M66 90Q44 86 38 70' },
            {
                d: `${circle(122, 64, 16)}${circle(38, 60, 14)}${circle(64, 64, 18)}`,
                fill: 'fill-wrapped-tape'
            },
            { d: 'M150 150Q148 104 152 60' },
            {
                d: PALM_TIPS.map(
                    ([x, y]) => `M152 60Q${(152 + x) / 2} ${Math.min(y, 60) - 12} ${x} ${y}`
                ).join('')
            }
        ]
    },
    /** O Teatro de Arena, com as arquibancadas em meia-lua. */
    arena: {
        viewBox: '0 0 200 110',
        strokes: [
            { d: 'M0 104L200 104' },
            {
                d: 'M10 96A90 70 0 0 1 190 96M26 96A74 56 0 0 1 174 96M42 96A58 42 0 0 1 158 96M58 96A42 28 0 0 1 142 96'
            },
            { d: 'M100 26L100 68M40 48L68 76M160 48L132 76' },
            { d: 'M66 96Q100 108 134 96', fill: 'fill-wrapped-ipe' }
        ]
    }
} satisfies Record<string, Sketch>;

/** Um lugar da UnB ou de Brasília desenhado a caneta, traço por traço. */
export function Landmark({
    name,
    className,
    delay = 0
}: {
    name: keyof typeof LANDMARKS;
    className?: string;
    delay?: number;
}) {
    const sketch: Sketch = LANDMARKS[name];
    return (
        <svg
            aria-hidden
            viewBox={sketch.viewBox}
            preserveAspectRatio="xMidYMax meet"
            className={cn('pointer-events-none absolute overflow-visible', className)}
        >
            {sketch.strokes.map((stroke, index) => (
                <m.path
                    key={`${stroke.d}${stroke.transform ?? ''}`}
                    d={stroke.d}
                    transform={stroke.transform}
                    className={stroke.fill}
                    fill={stroke.fill ? undefined : 'none'}
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                    initial={{ pathLength: 0, fillOpacity: 0 }}
                    animate={{ pathLength: 1, fillOpacity: 1 }}
                    transition={{
                        pathLength: {
                            duration: 0.8,
                            ease: 'easeInOut',
                            delay: delay + index * 0.08
                        },
                        fillOpacity: { duration: 0.4, delay: delay + index * 0.08 + 0.6 }
                    }}
                />
            ))}
            {sketch.label && (
                <m.text
                    x={sketch.label.x}
                    y={sketch.label.y}
                    fontSize={sketch.label.size}
                    fontWeight={900}
                    fill="currentColor"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ delay: delay + 0.6 }}
                >
                    {sketch.label.text}
                </m.text>
            )}
        </svg>
    );
}
