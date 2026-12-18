import type { WrappedBadge } from '@followw/core/lib/wrapped.ts';
import type { OwnedBadge } from '@followw/core/queries/followw-profile.ts';

import { ApiError } from '@followw/core/queries/errors.ts';
import { useClaimWrappedBadge } from '@followw/core/queries/wrapped.ts';
import { Check, Loader2 } from 'lucide-react';
import { m } from 'motion/react';
import { useState } from 'react';

import { ConfirmActionDialog } from '#/components/ConfirmActionDialog';
import { cn } from '#/lib/shadcn';

/** Grade dos emblemas das personas desbloqueadas; o resgate é único e não tem troca. */
export function BadgePicker({
    badges,
    year,
    claimed,
    onClaimed
}: {
    badges: WrappedBadge[];
    year: number;
    claimed?: OwnedBadge;
    onClaimed: (badge: OwnedBadge) => void;
}) {
    const [selected, setSelected] = useState<string>();
    const [confirming, setConfirming] = useState(false);
    const claim = useClaimWrappedBadge(year);
    const choice = badges.find((badge) => badge.key === selected);
    const error: unknown = claim.error;

    if (claimed) return <ClaimedBadge badge={claimed} />;

    const redeem = async () => {
        if (!choice) return;
        const badge = await claim.mutateAsync({ body: { badge: choice.key } }).catch(() => null);
        if (badge) onClaimed(badge);
    };

    return (
        <div className="flex min-h-0 w-full flex-1 flex-col gap-6">
            <div className="flex flex-col gap-2 text-center">
                <h2 className="text-3xl leading-none font-black tracking-tighter text-balance">
                    Escolha seu emblema de {year}
                </h2>
                <p className="text-sm text-balance text-white/70">
                    Ele vai para o seu perfil e não pode ser trocado depois.
                </p>
            </div>
            <ul
                data-wrapped-control=""
                aria-label="Emblemas desbloqueados"
                className="-mx-2 grid min-h-0 flex-1 auto-rows-min grid-cols-2 gap-3 overflow-y-auto overscroll-contain px-2 py-1"
            >
                {badges.map((badge) => {
                    const active = badge.key === selected;
                    return (
                        <li key={badge.key}>
                            <button
                                type="button"
                                aria-pressed={active}
                                onClick={() => setSelected(badge.key)}
                                className={cn(
                                    'relative flex w-full flex-col items-center gap-2 rounded-3xl bg-white/8 p-4 ring-1 ring-white/12 transition outline-none focus-visible:ring-2 focus-visible:ring-white',
                                    active && 'bg-white/16 ring-2 ring-white'
                                )}
                            >
                                {active && (
                                    <Check
                                        aria-hidden
                                        className="absolute top-3 right-3 size-4 rounded-full bg-white p-0.5 text-wrapped-ink"
                                    />
                                )}
                                <img
                                    src={badge.imageUrl}
                                    alt=""
                                    className="size-20 object-contain"
                                />
                                <span className="text-sm leading-tight font-bold text-balance">
                                    {badge.name}
                                </span>
                            </button>
                        </li>
                    );
                })}
            </ul>
            <div data-wrapped-control="" className="flex flex-col items-center gap-2">
                {error != null && (
                    <p role="alert" className="text-center text-sm text-white/80">
                        {error instanceof ApiError && error.isConflict
                            ? 'Você já resgatou o emblema deste Wrapped.'
                            : 'Não deu para resgatar agora. Tente de novo.'}
                    </p>
                )}
                <button
                    type="button"
                    disabled={!choice || claim.isPending}
                    onClick={() => setConfirming(true)}
                    className="flex items-center gap-2 rounded-full bg-white px-6 py-3 font-bold text-wrapped-ink shadow-xl transition disabled:opacity-40"
                >
                    {claim.isPending && <Loader2 className="size-4 animate-spin" />}
                    Resgatar emblema
                </button>
            </div>
            <ConfirmActionDialog
                open={confirming}
                onOpenChange={setConfirming}
                title={`Resgatar ${choice?.name ?? 'o emblema'}?`}
                description="Depois de resgatar, não dá para trocar por outro emblema deste Wrapped."
                confirmLabel="Resgatar"
                onConfirm={() => void redeem()}
            />
        </div>
    );
}

function ClaimedBadge({ badge }: { badge: OwnedBadge }) {
    return (
        <div className="flex flex-1 flex-col items-center justify-center gap-6 text-center">
            <m.img
                src={badge.imageUrl}
                alt=""
                className="size-40 object-contain"
                initial={{ scale: 0.6, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', bounce: 0.4, visualDuration: 0.6 }}
            />
            <div className="flex flex-col gap-2">
                <h2 className="text-3xl leading-none font-black tracking-tighter text-balance">
                    {badge.name}
                </h2>
                <p className="text-sm text-balance text-white/70">
                    Emblema resgatado! Ele já está no seu perfil.
                </p>
            </div>
        </div>
    );
}
