import { cn } from '#/lib/shadcn';

interface IllustrationProps {
    className?: string;
}

const svgProps = { 'aria-hidden': true, focusable: false } as const;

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

export const LoginTitleBell: React.FC = () => (
    <svg {...svgProps} viewBox="0 0 64 68" className="login-title-bell pointer-events-none">
        <circle cx="32" cy="9" r="6" fill="none" strokeWidth="4" className="stroke-warning" />
        <path
            d="M6 39a26 26 0 0 1 52 0C58 54 47 65 32 65S6 54 6 39Z"
            className="fill-gold stroke-warning"
            strokeWidth="2"
        />
        <path d="M8 44q24 13 48 0c-3 12-12 20-24 20S11 56 8 44Z" className="fill-warning/35" />
        <ellipse
            cx="21"
            cy="28"
            rx="6"
            ry="9"
            transform="rotate(32 21 28)"
            className="fill-white/50"
        />
        <path
            d="m42 27 2 4 4 .7-3 3 .7 4.3-3.7-2-3.7 2 .7-4.3-3-3 4-.7Z"
            className="fill-hero-foreground/75"
        />
        <path
            d="M5 42q27 14 54 0"
            fill="none"
            strokeWidth="4"
            strokeLinecap="round"
            className="stroke-warning"
        />
        <ellipse cx="31" cy="57" rx="4" ry="2.5" className="fill-hero-foreground/75" />
    </svg>
);

export const HeroSnowman: React.FC<IllustrationProps> = ({ className }) => (
    <svg {...svgProps} viewBox="0 0 110 150" className={cn('pointer-events-none', className)}>
        <ellipse cx="55" cy="143" rx="35" ry="4" className="fill-hero/20" />
        <ellipse cx="55" cy="106" rx="37" ry="35" className="fill-tint-sky" />
        <path
            d="M18 106a37 35 0 0 1 66-22c7 21-6 48-30 50-16 2-33-9-36-28Z"
            className="fill-card"
        />
        <path
            d="M29 37.6 80 46.6C83 52 83 59 80 66 75 77 65 82 53 82 35 82 25 70 25 55c0-7 1-13 4-17.4Z"
            className="fill-tint-sky"
        />
        <path
            d="m29 37.6 45 7.9c1 12-6 24-17 27-14 4-27-4-31-17 0-7 1-13 3-17.9Z"
            className="fill-card"
        />
        <g transform="translate(-1 3) rotate(10 57 28)">
            <rect x="37" y="5" width="41" height="34" rx="5" className="fill-hero-foreground" />
            <path d="M37 25h41v10H37Z" className="fill-primary" />
            <rect x="29" y="34" width="57" height="7" rx="3.5" className="fill-hero-foreground" />
        </g>
        <circle cx="44" cy="53" r="3.1" className="fill-hero-foreground" />
        <circle cx="58" cy="53" r="3.1" className="fill-hero-foreground" />
        <path d="M51 58q1-2 5-1l15 3c2 1 2 3 0 4l-15 3c-5 1-8-5-5-9Z" className="fill-gold" />
        <path
            d="M56 59q-1.2 2-.5 4.5m5.6-3.6q-.8 1.3-.4 2.7m4.7-1.9-.3 1.3"
            fill="none"
            strokeWidth="1.3"
            strokeLinecap="round"
            className="stroke-warning/85"
        />
        <path
            d="M39 79h15c-6 11-6 28-13 31-4 2-9 0-9-5 0-9 3-18 7-26Z"
            className="fill-destructive"
        />
        <path
            d="M30 76q25 7 50-2"
            fill="none"
            strokeWidth="12"
            strokeLinecap="round"
            className="stroke-primary"
        />
        <circle cx="60" cy="101" r="3.4" className="fill-hero-foreground" />
        <circle cx="59" cy="117" r="3.2" className="fill-hero-foreground" />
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
