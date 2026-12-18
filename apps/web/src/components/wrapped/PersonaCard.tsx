import type { Wrapped } from '@followw/core/lib/wrapped.ts';

import { LockKeyhole } from 'lucide-react';
import { memo } from 'react';

import rubyFlame from '#/assets/wrapped-ruby-flame.webp';
import { PERSONA_STYLES, PersonaIcon } from '#/components/wrapped/PersonaArt';
import { cn } from '#/lib/shadcn';

declare module 'react' {
    interface CSSProperties {
        '--persona-metal'?: string;
    }
}

export const PersonaCard = memo(function PersonaCard({
    card,
    locked = false,
    year,
    compact = false
}: {
    card: Wrapped['persona'];
    locked?: boolean;
    year: number;
    compact?: boolean;
}) {
    const { cardToken, petals } = PERSONA_STYLES[card.key];
    return (
        <div
            data-material={cardToken}
            data-compact={compact || undefined}
            className="persona-foil relative isolate flex size-full flex-col overflow-hidden rounded-3xl px-6 py-5 text-black"
            style={{ '--persona-metal': `var(--color-wrapped-${cardToken})` }}
        >
            {cardToken === 'ruby' && (
                <img
                    src={rubyFlame}
                    alt=""
                    draggable={false}
                    className="pointer-events-none absolute inset-0 -z-20 size-full max-w-none object-fill"
                />
            )}
            <div
                aria-hidden
                className="persona-brand flex items-center justify-between text-xs font-black tracking-tight"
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
                    'persona-caption relative flex flex-col items-center gap-2 pb-2',
                    locked && 'text-white'
                )}
            >
                <span className="persona-title text-2xl leading-none font-black tracking-tight text-balance">
                    {card.title}
                </span>
                {locked ? (
                    <span className="flex items-center gap-1.5 text-sm font-semibold text-white/85">
                        <LockKeyhole aria-hidden className="size-4" />
                        Não desbloqueado
                    </span>
                ) : (
                    <span className="persona-description text-sm leading-tight font-medium text-balance">
                        {card.description}
                    </span>
                )}
            </div>
        </div>
    );
});
