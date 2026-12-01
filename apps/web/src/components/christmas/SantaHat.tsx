import { cn } from '#/lib/shadcn';

/** Gorro de Papai Noel para enfeitar o logo; some no tema escuro. */
export const SantaHat: React.FC<{ className?: string }> = ({ className }) => (
    <svg
        aria-hidden="true"
        focusable="false"
        viewBox="0 0 64 52"
        className={cn('pointer-events-none dark:hidden', className)}
    >
        <path d="M8 40C10 22 24 8 42 8c6 0 10 4 12 8 2 8 4 16 4 24Z" className="fill-primary" />
        <path d="M44 10c6 2 9 8 10 16 1 5 3 9 4 14h-9c0-10-2-22-5-30Z" className="fill-black/10" />
        <rect x="3" y="36" width="58" height="12" rx="6" className="fill-card" />
        <circle cx="54" cy="14" r="7" className="fill-card" />
        <circle cx="52" cy="12" r="2" className="fill-hero/40" />
    </svg>
);
