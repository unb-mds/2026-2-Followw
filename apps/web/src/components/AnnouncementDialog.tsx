import type { MouseEvent } from 'react';

import {
    type AnnouncementButton,
    type AnnouncementMedia,
    announcementsQueryOptions,
    useReadAnnouncement
} from '@followw/core/queries/announcements.ts';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { ArrowUpRight } from 'lucide-react';

import { Button, buttonVariants } from '#/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle
} from '#/components/ui/dialog';
import { Markdown } from '#/lib/markdown';
import { useReducedMotionPreference } from '#/lib/motion';
import { cn } from '#/lib/shadcn';

function parseUrl(url: string) {
    try {
        return new URL(url, window.location.href);
    } catch {
        return null;
    }
}

function Media({ media }: { media: AnnouncementMedia }) {
    const reducedMotion = useReducedMotionPreference();
    const className = 'max-h-64 w-full rounded-lg bg-muted object-contain';
    if (media.type === 'image')
        return <img src={media.url} alt={media.alt} className={className} />;
    return (
        <video
            src={media.url}
            aria-label={media.alt || undefined}
            autoPlay={!reducedMotion}
            muted
            loop
            playsInline
            controls
            className={className}
        />
    );
}

/** Abre o link interno sem recarregar a página, que cancelaria o registro da leitura. */
function useInternalNavigation() {
    const router = useRouter();
    return (event: MouseEvent, { pathname, search, hash }: URL) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        router.history.push(pathname + search + hash);
    };
}

// textos longos quebram em vez de estourar o diálogo
const ACTION_CLASS = 'h-auto min-h-8 max-w-full py-1 text-center whitespace-normal';

function Action({
    button: { label, url },
    highlighted,
    onDismiss
}: {
    button: AnnouncementButton;
    highlighted: boolean;
    onDismiss: () => void;
}) {
    const navigate = useInternalNavigation();
    const variant = highlighted ? 'default' : 'outline';
    const target = url ? parseUrl(url) : null;
    if (!url || !target)
        return (
            <Button variant={variant} onClick={onDismiss} className={ACTION_CLASS}>
                {label}
            </Button>
        );
    if (target.origin !== window.location.origin)
        return (
            <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={onDismiss}
                className={cn(buttonVariants({ variant }), ACTION_CLASS)}
            >
                {label}
                <ArrowUpRight aria-hidden="true" />
                <span className="sr-only"> (abre em nova aba)</span>
            </a>
        );
    return (
        <a
            href={url}
            onClick={(event) => {
                onDismiss();
                navigate(event, target);
            }}
            className={cn(buttonVariants({ variant }), ACTION_CLASS)}
        >
            {label}
        </a>
    );
}

export function AnnouncementDialog() {
    const { data } = useQuery(announcementsQueryOptions);
    const read = useReadAnnouncement();
    const navigate = useInternalNavigation();
    const current = data?.[0];
    if (!current) return null;

    const dismiss = () => read.mutate({ params: { path: { announcement_id: current.id } } });

    return (
        <Dialog
            key={current.id}
            open
            onOpenChange={(open) => {
                if (!open) dismiss();
            }}
        >
            <DialogContent className="flex max-h-5/6 flex-col">
                <DialogHeader className="overflow-y-auto">
                    <DialogTitle className="pr-6 leading-snug wrap-anywhere">
                        {current.title}
                    </DialogTitle>
                    {current.media && <Media media={current.media} />}
                    <DialogDescription
                        render={<div />}
                        className="wrap-anywhere"
                        onClick={(event) => {
                            const link =
                                event.target instanceof Element && event.target.closest('a');
                            if (!link || link.target === '_blank') return;
                            const target = parseUrl(link.href);
                            if (!target) return;
                            dismiss();
                            navigate(event, target);
                        }}
                    >
                        <Markdown>{current.message}</Markdown>
                    </DialogDescription>
                </DialogHeader>
                <DialogFooter className="shrink-0 sm:flex-wrap">
                    {current.buttons.map((button, index) => (
                        <Action
                            key={button.label + button.url}
                            button={button}
                            highlighted={index === current.buttons.length - 1}
                            onDismiss={dismiss}
                        />
                    ))}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
