const BULBS_A = ['primary', 'gold', 'hero', 'holly', 'primary', 'hero'] as const;
const BULBS_B = ['gold', 'holly', 'primary', 'hero', 'gold', 'primary'] as const;
const FILL = {
    primary: 'fill-primary',
    gold: 'fill-gold',
    hero: 'fill-hero',
    holly: 'fill-holly'
} as const;

// duas voltas de fio de 96px; as lâmpadas ficam penduradas na curva
const SWAGS = [0, 96];
const BULB_POSITIONS = [
    { x: 19.2, y: 8.4, wireY: 4.48 },
    { x: 48, y: 12, wireY: 7 },
    { x: 76.8, y: 8.4, wireY: 4.48 }
];

function Layer({ id, colors }: { id: string; colors: readonly (keyof typeof FILL)[] }) {
    return (
        <pattern id={id} width="192" height="28" patternUnits="userSpaceOnUse">
            {SWAGS.map((offset, swag) => (
                <g key={offset} transform={`translate(${offset} 0)`}>
                    <path
                        d="M0 0 Q48 14 96 0"
                        fill="none"
                        strokeWidth="1.5"
                        className="stroke-hero-foreground/40"
                    />
                    {BULB_POSITIONS.map(({ x, y, wireY }, index) => (
                        <g key={x}>
                            <line
                                x1={x}
                                y1={wireY}
                                x2={x}
                                y2={y}
                                className="stroke-hero-foreground/60"
                            />
                            <rect
                                x={x - 1.5}
                                y={y}
                                width="3"
                                height="4"
                                rx="1"
                                className="fill-hero-foreground/60"
                            />
                            <circle
                                cx={x}
                                cy={y + 8}
                                r="4.5"
                                className={FILL[colors[swag * 3 + index]]}
                            />
                            <circle cx={x - 1.5} cy={y + 6.5} r="1.2" className="fill-white/60" />
                        </g>
                    ))}
                </g>
            ))}
        </pattern>
    );
}

/** Fio de luzes piscando no topo da página, só no tema claro. */
export const Garland: React.FC = () => (
    <svg
        aria-hidden="true"
        focusable="false"
        className="pointer-events-none absolute inset-x-0 top-0 z-50 h-7 w-full"
    >
        <defs>
            <Layer id="garland-a" colors={BULBS_A} />
            <Layer id="garland-b" colors={BULBS_B} />
        </defs>
        <rect width="100%" height="100%" fill="url(#garland-a)" />
        <rect width="100%" height="100%" fill="url(#garland-b)" className="garland-twinkle" />
    </svg>
);
