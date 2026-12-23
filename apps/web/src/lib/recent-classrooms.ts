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

export const isRecentList = (value: unknown): value is RecentClassroom[] =>
    Array.isArray(value) &&
    value.every(
        (item) =>
            typeof item?.id === 'string' &&
            typeof item.code === 'string' &&
            typeof item.name === 'string'
    );

export const recentClassrooms = storedValue(STORAGE_KEYS.RECENT_CLASSROOMS, EMPTY, isRecentList);

/** A turma aberta vai para o topo, sem repetir, e só as últimas 4 ficam. */
export function withRecent(list: RecentClassroom[], classroom: RecentClassroom) {
    return [classroom, ...list.filter(({ id }) => id !== classroom.id)].slice(0, MAX_RECENT);
}

// só a primeira turma aberta depois de carregar a página pode reordenar a lista
let reorderPending = true;

export function resetRecentReorder() {
    reorderPending = true;
}

/** Clique numa turma da sidebar não reordena a lista sob o cursor. */
export function keepRecentOrder() {
    reorderPending = false;
}

/** Turma nova vai para o topo; uma já salva só reordena ao carregar a página. */
export function rememberClassroom(classroom: RecentClassroom) {
    const list = recentClassrooms.getSnapshot();
    const known = list.some(({ id }) => id === classroom.id);
    const reorder = reorderPending || !known;
    reorderPending = false;
    const next = reorder
        ? withRecent(list, classroom)
        : list.map((item) => (item.id === classroom.id ? classroom : item));
    const unchanged = next.every(
        (item, index) =>
            item.id === list[index]?.id &&
            item.code === list[index].code &&
            item.name === list[index].name
    );
    if (unchanged && next.length === list.length) return;
    recentClassrooms.set(next);
}

export function useRecentClassrooms() {
    return useSyncExternalStore(
        recentClassrooms.subscribe,
        recentClassrooms.getSnapshot,
        recentClassrooms.getServerSnapshot
    );
}
