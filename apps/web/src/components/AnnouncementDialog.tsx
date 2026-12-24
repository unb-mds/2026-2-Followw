import { STORAGE_KEYS } from '@followw/core/lib/storage-keys.ts';
import { announcementsQueryOptions } from '@followw/core/queries/announcements.ts';
import { useQuery } from '@tanstack/react-query';
import { useState, useSyncExternalStore } from 'react';

import { Button } from '#/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle
} from '#/components/ui/dialog';
import { localStorageRepository } from '#/lib/local-storage';

function subscribe(onChange: () => void) {
    window.addEventListener('storage', onChange);
    return () => window.removeEventListener('storage', onChange);
}

function seenKey(id: string) {
    return `${STORAGE_KEYS.SEEN_ANNOUNCEMENT}:${id}`;
}

export function AnnouncementDialog() {
    const { data } = useQuery(announcementsQueryOptions);
    const [dismissed, setDismissed] = useState<string[]>([]);
    const current = useSyncExternalStore(
        subscribe,
        () =>
            data?.find(
                ({ id }) =>
                    !dismissed.includes(id) && localStorageRepository.get(seenKey(id)) !== true
            ),
        () => undefined
    );
    if (!current) return null;

    function dismiss(id: string) {
        localStorageRepository.set(seenKey(id), true);
        setDismissed((ids) => [...ids, id]);
    }

    return (
        <Dialog
            key={current.id}
            open
            onOpenChange={(open) => {
                if (!open) dismiss(current.id);
            }}
        >
            <DialogContent className="flex max-h-5/6 flex-col">
                <DialogHeader className="overflow-y-auto pr-6">
                    <DialogTitle className="leading-snug wrap-anywhere">
                        {current.title}
                    </DialogTitle>
                    <DialogDescription className="wrap-anywhere whitespace-pre-wrap">
                        {current.message}
                    </DialogDescription>
                </DialogHeader>
                <DialogFooter className="shrink-0">
                    <Button onClick={() => dismiss(current.id)}>Entendi</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
