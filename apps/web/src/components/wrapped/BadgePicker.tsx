import type { WrappedBadge } from '@followw/core/lib/wrapped.ts';
import type { OwnedBadge } from '@followw/core/queries/followw-profile.ts';

import { AlertDialog } from '@base-ui/react/alert-dialog';
import { previewPersona } from '@followw/core/lib/wrapped.ts';
import { ApiError } from '@followw/core/queries/errors.ts';
import { useClaimWrappedBadge } from '@followw/core/queries/wrapped.ts';
import { Check, Loader2 } from 'lucide-react';
import { m, useReducedMotion } from 'motion/react';
import { type PointerEvent, type ReactNode, useRef, useState } from 'react';

import { PERSONAS } from '#/components/wrapped/PersonaArt';
import { PersonaCard } from '#/components/wrapped/PersonaCard';
import { cn } from '#/lib/shadcn';

const SPRING = { type: 'spring', bounce: 0.3, visualDuration: 0.5 } as const;

/** Arranjo das cartas pela quantidade; com 5 ou mais, a grade comum que rola. */
function arrangement(count: number): {
    list: string;
    item?: (index: number) => string;
    shift?: (index: number) => string;
} {
    if (count === 1)
        return {
            list: 'grid-cols-1 content-center-safe justify-items-center',
            item: () => 'w-4/5'
        };
    if (count === 2)
        return {
            list: 'grid-cols-2 content-center-safe',
            // em diagonal: a segunda desce para a linha de baixo
            item: (index) => (index ? 'col-start-2 row-start-2' : 'col-start-1 row-start-1')
        };
    if (count === 3)
        return {
            list: 'grid-cols-2 content-center-safe',
            item: (index) => (index === 2 ? 'col-span-2 w-1/2 justify-self-center' : '')
        };
    if (count === 4)
        return {
            list: 'grid-cols-2 content-center-safe py-12',
            // colunas desencontradas: a da direita fica um terço de carta abaixo
            shift: (index) => (index % 2 ? 'translate-y-1/6' : '-translate-y-1/6')
        };
    return { list: 'grid-cols-2 content-start' };
}

/** Grade das cartas das personas desbloqueadas; o resgate é único e não tem troca. */
export function BadgePicker({
    badges,
    year,
    claimed,
    onSelect,
    onClaimed
}: {
    badges: WrappedBadge[];
    year: number;
    claimed?: OwnedBadge;
    onSelect?: (key: string) => void;
    onClaimed: (badge: OwnedBadge) => void;
}) {
    const reduce = useReducedMotion();
    const [selected, setSelected] = useState<string>();
    const [confirming, setConfirming] = useState(false);
    const claim = useClaimWrappedBadge((badge) => {
        onSelect?.(badge.key);
        onClaimed(badge);
    });
    // com uma carta só não há o que escolher: o botão resgata direto, sem confirmação
    const single = badges.length === 1;
    const choice = single ? badges[0] : badges.find((badge) => badge.key === selected);
    const error: unknown = claim.error;
    const layout = arrangement(badges.length);

    if (claimed) return <ClaimedBadge badge={claimed} year={year} />;

    const redeem = async () => {
        if (!choice || claim.isPending) return;
        try {
            await claim.mutateAsync({ body: { badge: choice.key } });
        } catch {
            // erro exibido abaixo do botão pelo estado `claim.error`
        } finally {
            setConfirming(false);
        }
    };

    return (
        <div className="flex min-h-0 w-full flex-1 flex-col gap-4">
            <m.div
                className="flex flex-col gap-2 text-center"
                initial={reduce ? false : { opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={SPRING}
            >
                <h2 className="text-3xl leading-none font-black tracking-tighter text-balance">
                    {single ? 'Resgate' : 'Escolha'} seu emblema de {year}
                </h2>
            </m.div>
            {/* com muitas cartas, a grade rola internamente e encadeia para o story nas pontas */}
            <ul
                data-wrapped-control=""
                aria-label="Emblemas desbloqueados"
                className={cn(
                    '-mx-5 -my-4 no-scrollbar grid min-h-0 flex-1 auto-rows-min gap-x-3 gap-y-4 overflow-y-auto px-5 py-6',
                    layout.list
                )}
            >
                {badges.map((badge, index) => {
                    const active = !single && badge.key === selected;
                    return (
                        <m.li
                            key={badge.key}
                            className={cn('perspective-midrange', layout.item?.(index))}
                            initial={
                                reduce ? false : { opacity: 0, y: 40, rotate: index % 2 ? 4 : -4 }
                            }
                            animate={{ opacity: 1, y: 0, rotate: 0 }}
                            transition={{ ...SPRING, delay: 0.15 + index * 0.07 }}
                        >
                            <div className={cn('transform-3d', layout.shift?.(index))}>
                                <m.button
                                    type="button"
                                    aria-label={badge.name}
                                    aria-pressed={active}
                                    onClick={() => {
                                        setSelected(badge.key);
                                        onSelect?.(badge.key);
                                    }}
                                    animate={{
                                        scale: active ? 1.06 : selected && !single ? 0.94 : 1,
                                        opacity: selected && !single && !active ? 0.55 : 1
                                    }}
                                    whileTap={reduce ? undefined : { scale: 0.97 }}
                                    transition={SPRING}
                                    className="group mx-auto block w-5/6 rounded-3xl outline-none transform-3d"
                                >
                                    {/* o mesmo balanço do botão de compartilhar, fora de fase entre as cartas */}
                                    <div
                                        className="animate-hint motion-reduce:animate-none"
                                        style={{ animationDelay: `${-index * 0.6}s` }}
                                    >
                                        <div
                                            className={cn(
                                                'relative rotate-x-6 transition-transform duration-500 transform-3d',
                                                index % 2 ? '-rotate-y-10' : 'rotate-y-10',
                                                active && 'rotate-x-0 rotate-y-0'
                                            )}
                                        >
                                            <BadgeCard badge={badge} year={year}>
                                                <span
                                                    aria-hidden
                                                    className={cn(
                                                        'persona-compact-ring opacity-0 transition-opacity duration-200 group-focus-visible:opacity-100',
                                                        active && 'opacity-100'
                                                    )}
                                                />
                                                {active && (
                                                    <m.span
                                                        aria-hidden
                                                        className="absolute top-2 right-2 z-10 flex size-7 items-center justify-center rounded-full bg-white text-wrapped-ink shadow-lg"
                                                        initial={reduce ? false : { scale: 0 }}
                                                        animate={{ scale: 1 }}
                                                        transition={{
                                                            type: 'spring',
                                                            bounce: 0.5,
                                                            visualDuration: 0.3
                                                        }}
                                                    >
                                                        <Check className="size-4" strokeWidth={3} />
                                                    </m.span>
                                                )}
                                            </BadgeCard>
                                        </div>
                                    </div>
                                </m.button>
                            </div>
                        </m.li>
                    );
                })}
            </ul>
            <m.div
                data-wrapped-control=""
                className="relative z-10 flex flex-col items-center gap-2"
                initial={reduce ? false : { opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...SPRING, delay: 0.3 + badges.length * 0.07 }}
            >
                {error != null && (
                    <p role="alert" className="text-center text-sm text-white/80">
                        {error instanceof ApiError &&
                        error.isConflict &&
                        typeof error.detail === 'string'
                            ? error.detail
                            : 'Não deu para resgatar agora. Tente de novo.'}
                    </p>
                )}
                <m.button
                    type="button"
                    disabled={!choice || claim.isPending}
                    onClick={() => (single ? void redeem() : setConfirming(true))}
                    animate={{ scale: choice ? 1 : 0.94, opacity: choice ? 1 : 0.4 }}
                    whileTap={reduce || !choice ? undefined : { scale: 0.95 }}
                    transition={{ type: 'spring', bounce: 0.5, visualDuration: 0.35 }}
                    className="flex items-center gap-2 rounded-full bg-white px-6 py-3 font-bold text-wrapped-ink shadow-xl"
                >
                    {claim.isPending && <Loader2 className="size-4 animate-spin" />}
                    {claim.isPending ? 'Resgatando…' : 'Resgatar emblema'}
                </m.button>
            </m.div>
            <ConfirmClaim
                badge={choice}
                year={year}
                open={confirming}
                pending={claim.isPending}
                onOpenChange={(open) => {
                    if (!claim.isPending) setConfirming(open);
                }}
                onConfirm={() => void redeem()}
            />
        </div>
    );
}

function BadgeCard({
    badge,
    year,
    children
}: {
    badge: WrappedBadge;
    year: number;
    children?: ReactNode;
}) {
    const persona = PERSONAS.find((key) => key === badge.key);

    return (
        <div className="@container relative aspect-5/7 w-full">
            <div aria-hidden className="size-full">
                {persona ? (
                    <PersonaCard card={previewPersona(persona)} year={year} compact />
                ) : (
                    <img
                        src={badge.imageUrl}
                        alt=""
                        draggable={false}
                        className="size-full rounded-[10cqw] object-contain shadow-2xl"
                    />
                )}
            </div>
            {children}
        </div>
    );
}

/** Confirmação no visual do Wrapped: fundo escuro, a carta escolhida e botões em pílula. */
function ConfirmClaim({
    badge,
    year,
    open,
    pending,
    onOpenChange,
    onConfirm
}: {
    badge?: WrappedBadge;
    year: number;
    open: boolean;
    pending: boolean;
    onOpenChange: (open: boolean) => void;
    onConfirm: () => void;
}) {
    return (
        <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
            <AlertDialog.Portal>
                <AlertDialog.Backdrop className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0" />
                <AlertDialog.Popup className="fixed inset-x-6 top-1/2 z-50 mx-auto flex max-w-80 -translate-y-1/2 flex-col items-center gap-5 rounded-4xl bg-wrapped-black p-6 text-center text-white shadow-2xl ring-1 ring-white/12 transition duration-200 outline-none data-ending-style:scale-90 data-ending-style:opacity-0 data-starting-style:scale-90 data-starting-style:opacity-0">
                    {badge && <InteractiveBadgeCard badge={badge} year={year} className="w-40" />}
                    <div className="flex flex-col gap-2">
                        <AlertDialog.Title className="text-2xl leading-none font-black tracking-tighter text-balance">
                            Resgatar {badge?.name ?? 'o emblema'}?
                        </AlertDialog.Title>
                        <AlertDialog.Description className="text-sm text-balance text-white/70">
                            Após resgatar, é exibido no perfil e não pode ser alterado por outro
                            emblema deste Wrapped.
                        </AlertDialog.Description>
                    </div>
                    <div className="flex w-full flex-col gap-2">
                        {/* oxlint-disable-next-line followw/no-raw-ui-element -- botão estilizado do tema próprio do Wrapped */}
                        <button
                            type="button"
                            disabled={pending}
                            onClick={onConfirm}
                            className="flex items-center justify-center gap-2 rounded-full bg-white px-6 py-3 font-bold text-wrapped-ink shadow-xl transition active:scale-95 disabled:opacity-70"
                        >
                            {pending && <Loader2 className="size-4 animate-spin" />}
                            {pending ? 'Resgatando…' : 'Resgatar'}
                        </button>
                        <AlertDialog.Close
                            disabled={pending}
                            className="rounded-full px-6 py-3 font-bold text-white/80 ring-1 ring-white/20 transition active:scale-95 disabled:opacity-40"
                        >
                            Cancelar
                        </AlertDialog.Close>
                    </div>
                </AlertDialog.Popup>
            </AlertDialog.Portal>
        </AlertDialog.Root>
    );
}

function InteractiveBadgeCard({
    badge,
    year,
    className
}: {
    badge: WrappedBadge;
    year: number;
    className: string;
}) {
    const reduce = useReducedMotion();
    const pointer = useRef<{ id: number; x: number; y: number }>(null);
    const dragged = useRef(false);
    const [tilted, setTilted] = useState(false);
    const [angles, setAngles] = useState<{ rotateX: number; rotateY: number } | null>(null);

    function startDrag(event: PointerEvent<HTMLButtonElement>) {
        if (!event.isPrimary || event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
        dragged.current = false;
    }

    function moveCard(event: PointerEvent<HTMLButtonElement>) {
        const start = pointer.current;
        if (!start || start.id !== event.pointerId) return;
        const x = event.clientX - start.x;
        const y = event.clientY - start.y;
        if (!dragged.current && Math.hypot(x, y) < 5) return;
        dragged.current = true;
        setAngles({
            rotateX: Math.max(-20, Math.min(20, -y / 3)),
            rotateY: Math.max(-24, Math.min(24, x / 3))
        });
    }

    function endDrag(event: PointerEvent<HTMLButtonElement>) {
        if (pointer.current?.id !== event.pointerId) return;
        pointer.current = null;
        setAngles(null);
    }

    return (
        // oxlint-disable-next-line followw/no-raw-ui-element -- carta 3D interativa arrastável
        <button
            type="button"
            aria-label={`Inclinar ${badge.name}`}
            aria-pressed={tilted}
            className={cn(
                'block max-w-full shrink-0 cursor-grab touch-none rounded-3xl select-none perspective-midrange focus-visible:focus-ring active:cursor-grabbing',
                className
            )}
            onPointerDown={startDrag}
            onPointerMove={moveCard}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onLostPointerCapture={endDrag}
            onClick={(event) => {
                if (event.detail === 0 || !dragged.current) setTilted((value) => !value);
            }}
        >
            <m.div
                className="pointer-events-none transform-3d"
                initial={reduce ? false : { scale: 0.9, opacity: 0, rotateY: -24, rotateX: 10 }}
                animate={{
                    scale: 1,
                    opacity: 1,
                    ...(angles ?? { rotateX: tilted ? 9 : 0, rotateY: tilted ? -18 : 0 })
                }}
                transition={reduce || angles ? { duration: 0 } : SPRING}
            >
                <BadgeCard badge={badge} year={year} />
            </m.div>
        </button>
    );
}

function ClaimedBadge({ badge, year }: { badge: OwnedBadge; year: number }) {
    const reduce = useReducedMotion();
    return (
        <div className="flex flex-1 flex-col items-center justify-center gap-6 text-center">
            <InteractiveBadgeCard badge={badge} year={year} className="w-64" />
            <m.div
                className="flex flex-col items-center gap-2"
                initial={reduce ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...SPRING, delay: 0.3 }}
            >
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-bold tracking-wide text-white uppercase">
                    <Check aria-hidden className="size-3.5" strokeWidth={3} />
                    Resgate confirmado
                </span>
                <h2 className="text-3xl leading-none font-black tracking-tighter text-balance">
                    {badge.name}
                </h2>
                <p className="text-sm text-balance text-white/70">
                    Emblema resgatado! Ele já está no seu perfil.
                </p>
            </m.div>
        </div>
    );
}
