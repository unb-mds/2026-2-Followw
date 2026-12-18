import type { OwnedBadge } from '@followw/core/queries/followw-profile.ts';

import { ProfileSection } from '#/components/profile/ProfileOverview';
import {
    Popover,
    PopoverContent,
    PopoverDescription,
    PopoverHeader,
    PopoverTitle,
    PopoverTrigger
} from '#/components/ui/popover';

const CLAIMED_AT = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long' });

/** Emblemas resgatados; some quando o usuário ainda não tem nenhum. */
export function ProfileBadges({ badges }: { badges: OwnedBadge[] }) {
    if (badges.length === 0) return null;
    return (
        <ProfileSection title="Emblemas" compact>
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {badges.map((badge) => (
                    <li key={badge.key}>
                        <Popover>
                            <PopoverTrigger
                                aria-label={`Ver o emblema ${badge.name}`}
                                className="flex w-full flex-col items-center gap-2 rounded-2xl bg-card p-3 shadow-card ring-1 ring-foreground/8 transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                            >
                                <img
                                    src={badge.imageUrl}
                                    alt=""
                                    className="size-14 object-contain"
                                    loading="lazy"
                                />
                                <span className="line-clamp-2 text-center text-xs leading-tight font-medium text-balance">
                                    {badge.name}
                                </span>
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
        </ProfileSection>
    );
}
