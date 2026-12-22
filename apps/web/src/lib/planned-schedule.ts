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

export function markSubmitted(items: readonly PlannedClass[], submittedAt: string) {
    const keys = new Set(items.map(classKey));
    plannedSchedule.set(
        plannedSchedule
            .getSnapshot()
            .map((item) =>
                keys.has(classKey(item))
                    ? Object.assign({}, item, { submitted_at: submittedAt })
                    : item
            )
    );
}
