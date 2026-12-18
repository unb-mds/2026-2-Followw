import type { OwnedBadge } from '@followw/core/queries/followw-profile.ts';

import {
    Popover,
    PopoverContent,
    PopoverDescription,
    PopoverHeader,
    PopoverTitle,
    PopoverTrigger
} from '#/components/ui/popover';

declare module 'react' {
    interface CSSProperties {
        '--badge-color'?: string;
    }
}

const CLAIMED_AT = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long' });

/** Ícones dos emblemas exibidos ao lado do nome; some quando não há nenhum. */
export function ProfileBadges({ badges }: { badges: OwnedBadge[] }) {
    if (badges.length === 0) return null;
    return (
        <ul aria-label="Emblemas" className="flex shrink-0 items-center gap-1">
            {badges.map((badge) => (
                <li key={badge.key} className="transition-transform hover:-translate-y-0.5">
                    <Popover>
                        <PopoverTrigger
                            aria-label={`Ver o emblema ${badge.name}`}
                            style={{ '--badge-color': badge.color ?? undefined }}
                            className="block rounded-sm text-muted-foreground transition-colors outline-none hover:text-(--badge-color,var(--color-foreground)) focus-visible:focus-ring active:scale-95 active:text-(--badge-color,var(--color-foreground)) data-[popup-open]:text-(--badge-color,var(--color-foreground))"
                        >
                            {/* o SVG vira máscara para o ícone seguir a cor do emblema */}
                            <span
                                aria-hidden="true"
                                className="block size-6 bg-current mask-contain mask-center mask-no-repeat"
                                style={{ maskImage: `url("${badge.iconUrl}")` }}
                            />
                        </PopoverTrigger>
                        <PopoverContent className="w-64">
                            <PopoverHeader>
                                <PopoverTitle>{badge.name}</PopoverTitle>
                                <PopoverDescription>{badge.description}</PopoverDescription>
                            </PopoverHeader>
                            <p className="text-xs text-muted-foreground">
                                Resgatado em {CLAIMED_AT.format(new Date(badge.claimedAt))}
                            </p>
                        </PopoverContent>
                    </Popover>
                </li>
            ))}
        </ul>
    );
}
