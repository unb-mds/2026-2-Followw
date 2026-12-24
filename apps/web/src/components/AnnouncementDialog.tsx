import { announcementsQueryOptions } from '@followw/core/queries/announcements.ts';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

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

export function AnnouncementDialog() {
    const { data } = useQuery(announcementsQueryOptions);
    const [seen, setSeen] = useState(() => {
        const ids = localStorageRepository.get<string[]>('announcements');
        return Array.isArray(ids) ? ids : [];
    });
    const current = data?.find(({ id }) => !seen.includes(id));
    if (!current) return null;

    function dismiss(id: string) {
        const next = [...seen, id];
        localStorageRepository.set('announcements', next);
        setSeen(next);
    }

    return (
        <Dialog
            key={current.id}
            open
            onOpenChange={(open) => {
                if (!open) dismiss(current.id);
            }}
        >
            <DialogContent>
                <DialogHeader>
                    <DialogTitle className="wrap-anywhere">{current.title}</DialogTitle>
                    <DialogDescription className="max-h-64 overflow-y-auto wrap-anywhere whitespace-pre-wrap">
                        {current.message}
                    </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                    <Button onClick={() => dismiss(current.id)}>Entendi</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
