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

export const LANDMARKS = {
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
