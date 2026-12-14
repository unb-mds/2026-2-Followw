import { STORAGE_KEYS } from '@followw/core/lib/storage-keys.ts';
import { useSyncExternalStore } from 'react';

import { storedValue } from '#/lib/local-storage';

export interface RecentClassroom {
    id: string;
    code: string;
    name: string;
}

const MAX_RECENT = 4;
const EMPTY: RecentClassroom[] = [];
export const recentClassrooms = storedValue(STORAGE_KEYS.RECENT_CLASSROOMS, EMPTY);

/** A turma aberta vai para o topo, sem repetir, e só as últimas 4 ficam. */
export function withRecent(list: RecentClassroom[], classroom: RecentClassroom) {
    return [classroom, ...list.filter(({ id }) => id !== classroom.id)].slice(0, MAX_RECENT);
}

export function rememberClassroom(classroom: RecentClassroom) {
    const list = recentClassrooms.getSnapshot();
    const [first] = list;
    if (
        first?.id === classroom.id &&
        first.code === classroom.code &&
        first.name === classroom.name
    )
        return;
    recentClassrooms.set(withRecent(list, classroom));
}

export function useRecentClassrooms() {
    return useSyncExternalStore(
        recentClassrooms.subscribe,
        recentClassrooms.getSnapshot,
        recentClassrooms.getServerSnapshot
    );
}
