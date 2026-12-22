import type { PlannedClass } from '@followw/core/lib/planned-schedule.ts';

import { classKey } from '@followw/core/lib/planned-schedule.ts';
import { STORAGE_KEYS } from '@followw/core/lib/storage-keys.ts';

import { storedValue } from '#/lib/local-storage';

const EMPTY: PlannedClass[] = [];
export const plannedSchedule = storedValue(STORAGE_KEYS.SCHEDULE, EMPTY);

/** Tira da grade só as turmas dadas. */
export function removePlanned(items: readonly PlannedClass[]) {
    const keys = new Set(items.map(classKey));
    const kept = plannedSchedule.getSnapshot().filter((item) => !keys.has(classKey(item)));
    if (kept.length) plannedSchedule.set(kept);
    else plannedSchedule.clear();
}

/** Devolve à turma só os dados dela, sem as marcas da matrícula. */
function unmarked({
    status: _status,
    submitted_at: _submitted,
    removing: _removing,
    removed_at: _removed,
    ...item
}: PlannedClass): PlannedClass {
    return item;
}

function replacePlanned(items: readonly PlannedClass[]) {
    const changed = new Map(items.map((item) => [classKey(item), item]));
    const kept = plannedSchedule.getSnapshot().map((item) => {
        const next = changed.get(classKey(item));
        changed.delete(classKey(item));
        return next ?? item;
    });
    plannedSchedule.set([...kept, ...changed.values()]);
}

/** Tira da grade uma turma em processamento; a matrícula só muda ao confirmar. */
export function markRemoving(item: PlannedClass) {
    const { submitted_at } = item;
    replacePlanned([{ ...unmarked(item), ...(submitted_at && { submitted_at }), removing: true }]);
}

/** Põe a turma na grade; se a retirada não foi confirmada, só a desfaz. */
export function addPlanned(item: PlannedClass) {
    const stored = plannedSchedule
        .getSnapshot()
        .find((entry) => classKey(entry) === classKey(item));
    const { submitted_at } = stored?.removing ? stored : {};
    replacePlanned([{ ...unmarked(item), ...(submitted_at && { submitted_at }) }]);
}

export function markSubmitted(
    items: readonly PlannedClass[],
    removals: readonly PlannedClass[],
    at: string
) {
    replacePlanned([
        ...items.map((item) => Object.assign(unmarked(item), { submitted_at: at })),
        ...removals.map((item) => Object.assign(unmarked(item), { removed_at: at }))
    ]);
}
