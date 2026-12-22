import type { PlannedClass } from '@followw/core/lib/planned-schedule.ts';

import { classKey, isPendingSubmission, isRemoved } from '@followw/core/lib/planned-schedule.ts';
import { STORAGE_KEYS } from '@followw/core/lib/storage-keys.ts';

import { storedValue } from '#/lib/local-storage';

const EMPTY: PlannedClass[] = [];
export const plannedSchedule = storedValue(STORAGE_KEYS.SCHEDULE, EMPTY);

/** Tira da grade só as turmas dadas, preservando retiradas já enviadas ao SIGAA. */
export function removePlanned(items: readonly PlannedClass[]) {
    const keys = new Set(items.map(classKey));
    const kept = plannedSchedule.getSnapshot().flatMap((item) => {
        if (!keys.has(classKey(item))) return [item];
        return item.readding && isRemoved(item)
            ? [{ ...unmarked(item), removed_at: item.removed_at }]
            : [];
    });
    if (kept.length) plannedSchedule.set(kept);
    else plannedSchedule.clear();
}

/** Devolve à turma só os dados dela, sem as marcas da matrícula. */
function unmarked({
    status: _status,
    submitted_at: _submitted,
    removing: _removing,
    removed_at: _removed,
    readding: _readding,
    ...item
}: PlannedClass) {
    return item;
}

function replacePlanned(items: readonly PlannedClass[]) {
    const next = new Map(plannedSchedule.getSnapshot().map((item) => [classKey(item), item]));
    for (const item of items) next.set(classKey(item), item);
    plannedSchedule.set([...next.values()]);
}

/** Tira da grade uma turma em processamento; a matrícula só muda ao confirmar. */
export function markRemoving(item: PlannedClass) {
    const { submitted_at } = item;
    replacePlanned([{ ...unmarked(item), ...(submitted_at && { submitted_at }), removing: true }]);
}

/** Põe a turma na grade; desfaz remoção pendente ou marca reenvio se já foi retirada. */
export function addPlanned(item: PlannedClass) {
    const stored = plannedSchedule
        .getSnapshot()
        .find((entry) => classKey(entry) === classKey(item));
    if (stored?.removing && isPendingSubmission(stored)) {
        replacePlanned([{ ...unmarked(item), submitted_at: stored.submitted_at }]);
        return;
    }
    if (stored && isRemoved(stored)) {
        replacePlanned([{ ...unmarked(item), removed_at: stored.removed_at, readding: true }]);
        return;
    }
    replacePlanned([unmarked(item)]);
}

export function markSubmitted(
    items: readonly PlannedClass[],
    removals: readonly PlannedClass[],
    at: string
) {
    replacePlanned([
        ...items.map((item) => ({ ...unmarked(item), submitted_at: at })),
        ...removals.map((item) => ({ ...unmarked(item), removed_at: at }))
    ]);
}
