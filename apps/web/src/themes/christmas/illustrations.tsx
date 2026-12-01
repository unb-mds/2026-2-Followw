import { cn } from '#/lib/shadcn';

interface IllustrationProps {
    className?: string;
}

const svgProps = { 'aria-hidden': true, focusable: false } as const;

export const ChristmasTree: React.FC<IllustrationProps> = ({ className }) => (
    <svg {...svgProps} viewBox="0 0 120 156" className={cn('pointer-events-none', className)}>
        <g strokeLinejoin="round" strokeWidth="8" className="fill-holly stroke-holly">
            <path d="M60 20 90 56H30Z" />
            <path d="M60 44 102 94H18Z" />
            <path d="M60 72 114 130H6Z" />
        </g>
        <path d="M60 72 114 130H60Z" className="fill-black/8" />
        <path d="M60 44 102 94H60Z" className="fill-black/8" />
        <rect x="42" y="130" width="36" height="20" rx="4" className="fill-primary" />
        <rect x="42" y="130" width="36" height="6" rx="3" className="fill-white/30" />
        <path
            d="M60 2 63.5 11.2 73.3 11.7 65.7 17.9 68.2 27.3 60 22 51.8 27.3 54.3 17.9 46.7 11.7 56.5 11.2Z"
            strokeLinejoin="round"
            strokeWidth="3"
            className="fill-gold stroke-gold"
        />
        <circle cx="52" cy="56" r="5" className="fill-primary" />
        <circle cx="72" cy="78" r="5" className="fill-gold" />
        <circle cx="46" cy="94" r="5" className="fill-hero" />
        <circle cx="68" cy="108" r="5.5" className="fill-primary" />
        <circle cx="34" cy="120" r="5" className="fill-gold" />
        <circle cx="90" cy="118" r="5" className="fill-hero" />
        <circle cx="50.5" cy="54.5" r="1.5" className="fill-white/70" />
        <circle cx="70.5" cy="76.5" r="1.5" className="fill-white/70" />
    </svg>
);

export const GiftBox: React.FC<IllustrationProps> = ({ className }) => (
    <svg {...svgProps} viewBox="0 0 100 100" className={cn('pointer-events-none', className)}>
        <rect x="14" y="42" width="72" height="50" rx="6" className="fill-primary" />
        <rect x="14" y="42" width="72" height="12" className="fill-black/10" />
        <rect x="8" y="30" width="84" height="18" rx="6" className="fill-primary" />
        <rect x="8" y="30" width="84" height="6" rx="3" className="fill-white/30" />
        <rect x="43" y="30" width="14" height="62" className="fill-card" />
        <ellipse
            cx="37"
            cy="22"
            rx="15"
            ry="9"
            transform="rotate(-25 37 22)"
            className="fill-card stroke-hero/50"
            strokeWidth="2"
        />
        <ellipse
            cx="63"
            cy="22"
            rx="15"
            ry="9"
            transform="rotate(25 63 22)"
            className="fill-card stroke-hero/50"
            strokeWidth="2"
        />
        <circle cx="50" cy="27" r="6" className="fill-card stroke-hero/50" strokeWidth="2" />
    </svg>
);

export const Ornament: React.FC<IllustrationProps> = ({ className }) => (
    <svg {...svgProps} viewBox="0 0 60 96" className={cn('pointer-events-none', className)}>
        <path d="M30 0v30" strokeWidth="2" className="stroke-hero-foreground/40" />
        <rect x="23" y="26" width="14" height="10" rx="3" className="fill-gold" />
        <circle cx="30" cy="62" r="26" className="fill-primary" />
        <path
            d="M7 54q23 14 46 0M5 66q25 14 50 0"
            fill="none"
            strokeWidth="5"
            strokeLinecap="round"
            className="stroke-white/45"
        />
        <ellipse
            cx="20"
            cy="48"
            rx="5"
            ry="8"
            transform="rotate(25 20 48)"
            className="fill-white/50"
        />
    </svg>
);

export const CandyCane: React.FC<IllustrationProps> = ({ className }) => (
    <svg {...svgProps} viewBox="0 0 64 120" className={cn('pointer-events-none', className)}>
        <path
            d="M48 114V36a16 16 0 0 0-32 0"
            fill="none"
            strokeWidth="14"
            strokeLinecap="round"
            className="stroke-primary"
        />
        <path
            d="M48 112V36a16 16 0 0 0-32 0"
            fill="none"
            strokeWidth="14"
            strokeDasharray="7 11"
            className="stroke-card"
        />
        <path
            d="M41 100V36a9 9 0 0 0-18 0"
            fill="none"
            strokeWidth="3"
            strokeLinecap="round"
            className="stroke-white/40"
        />
    </svg>
);

export const Snowman: React.FC<IllustrationProps> = ({ className }) => (
    <svg {...svgProps} viewBox="0 0 100 140" className={cn('pointer-events-none', className)}>
        <circle cx="50" cy="104" r="32" className="fill-card stroke-hero/60" strokeWidth="3" />
        <circle cx="50" cy="56" r="22" className="fill-card stroke-hero/60" strokeWidth="3" />
        <path d="M22 38h56v6H22Z" className="fill-hero-foreground" />
        <rect x="32" y="12" width="36" height="28" rx="4" className="fill-hero-foreground" />
        <rect x="32" y="30" width="36" height="6" className="fill-primary" />
        <circle cx="42" cy="54" r="2.5" className="fill-hero-foreground" />
        <circle cx="58" cy="54" r="2.5" className="fill-hero-foreground" />
        <path d="M50 58l16 4-16 4Z" className="fill-warning" />
        <path d="M30 76q20 12 40 0l2 8q-22 12-44 0Z" className="fill-primary" />
        <circle cx="50" cy="100" r="3" className="fill-hero-foreground" />
        <circle cx="50" cy="112" r="3" className="fill-hero-foreground" />
        <circle cx="50" cy="124" r="3" className="fill-hero-foreground" />
    </svg>
);
