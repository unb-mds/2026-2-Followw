import { Snowflake } from 'lucide-react';

import { cn } from '#/lib/shadcn';

const SIZES = ['size-2.5', 'size-3', 'size-3.5', 'size-4', 'size-5'];

// determinístico para o SSR e o cliente renderizarem o mesmo HTML
const FLAKES = Array.from({ length: 18 }, (_, index) => ({
    id: `flake-${index}`,
    left: `${(index * 37 + 5) % 100}%`,
    size: SIZES[index % SIZES.length],
    duration: `${16 + ((index * 7) % 11)}s`,
    delay: `${-((index * 5) % 19)}s`,
    drift: `${((index % 5) - 2) * 4}vw`
}));

/** Neve caindo ao fundo das páginas no tema natalino. */
export const Snowfall: React.FC = () => (
    <div
        aria-hidden="true"
        className="snowfall pointer-events-none fixed inset-0 -z-10 overflow-hidden motion-reduce:hidden"
    >
        {FLAKES.map((flake) => (
            <Snowflake
                key={flake.id}
                className={cn('snowflake absolute top-0 text-hero', flake.size)}
                style={
                    {
                        left: flake.left,
                        '--duration': flake.duration,
                        '--delay': flake.delay,
                        '--drift': flake.drift
                    } as React.CSSProperties
                }
            />
        ))}
    </div>
);
