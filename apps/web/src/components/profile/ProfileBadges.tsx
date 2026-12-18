import type { OwnedBadge } from '@followw/core/queries/followw-profile.ts';

import {
    Popover,
    PopoverContent,
    PopoverDescription,
    PopoverHeader,
    PopoverTitle,
    PopoverTrigger
} from '#/components/ui/popover';

const CLAIMED_AT = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long' });

/** Ícones dos emblemas empilhados à direita da identidade; some quando não há nenhum. */
export function ProfileBadges({ badges }: { badges: OwnedBadge[] }) {
    if (badges.length === 0) return null;
    return (
        <ul aria-label="Emblemas" className="flex items-center gap-2">
            {badges.map((badge) => (
                <li key={badge.key} className="transition-transform hover:-translate-y-0.5">
                    <Popover>
                        <PopoverTrigger
                            aria-label={`Ver o emblema ${badge.name}`}
                            className="block rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:focus-ring active:scale-95"
                        >
                            {/* o SVG vira máscara para o ícone seguir a cor do texto */}
                            <span
                                aria-hidden="true"
                                className="block size-9 bg-current mask-contain mask-center mask-no-repeat"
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
