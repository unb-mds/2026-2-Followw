import { Link } from '@tanstack/react-router';
import { ChevronRight, Code2 } from 'lucide-react';

export function DeveloperPortalLink() {
    return (
        <Link
            to="/developers"
            className="flex min-h-14 items-center gap-3 p-4 text-sm font-medium transition-colors not-first:border-t hover:bg-accent focus-visible:focus-ring-inset"
        >
            <Code2 className="size-5 shrink-0 text-primary" aria-hidden="true" />
            <span className="flex-1">Portal de desenvolvedores</span>
            <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
        </Link>
    );
}
