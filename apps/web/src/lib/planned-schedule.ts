import type { PlannedClass } from '@followw/core/lib/planned-schedule.ts';

import { classKey, isPendingSubmission } from '@followw/core/lib/planned-schedule.ts';
import { STORAGE_KEYS } from '@followw/core/lib/storage-keys.ts';

import { storedValue } from '#/lib/local-storage';

const EMPTY: PlannedClass[] = [];

const isPlannedClass = (value: unknown): value is PlannedClass =>
    typeof value === 'object' &&
    value !== null &&
    'code' in value &&
    typeof value.code === 'string' &&
    'number' in value &&
    typeof value.number === 'string' &&
    'semester' in value &&
    typeof value.semester === 'string';

export const isPlannedList = (value: unknown): value is PlannedClass[] =>
    Array.isArray(value) && value.every(isPlannedClass);

export const plannedSchedule = storedValue(STORAGE_KEYS.SCHEDULE, EMPTY, isPlannedList);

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

/** Põe a turma na grade; desfaz a remoção ainda não confirmada. */
export function addPlanned(item: PlannedClass) {
    const stored = plannedSchedule
        .getSnapshot()
        .find((entry) => classKey(entry) === classKey(item));
    if (stored?.removing) {
        if (isPendingSubmission(stored))
            replacePlanned([{ ...unmarked(item), submitted_at: stored.submitted_at }]);
        else removePlanned([item]);
        return;
    }
    replacePlanned([unmarked(item)]);
}

/** Remove marcações `removing` de semestres cuja matrícula não está mais aberta. */
export function pruneStaleRemovals(openSemester?: string) {
    const stale = plannedSchedule
        .getSnapshot()
        .filter((item) => item.removing && item.semester !== openSemester);
    if (stale.length) removePlanned(stale);
}

/** Volta ao que já foi enviado: tira as turmas novas e desfaz as remoções não confirmadas. */
export function discardChanges(items: readonly PlannedClass[], removals: readonly PlannedClass[]) {
    removePlanned([...items, ...removals.filter((item) => !item.submitted_at)]);
    for (const item of removals) if (item.submitted_at) addPlanned(item);
}

/** Aplica o que o SIGAA confirmou: a retirada some e a solicitação fica em processamento. */
export function markSubmitted(
    items: readonly PlannedClass[],
    removals: readonly PlannedClass[],
    at: string
) {
    removePlanned(removals);
    if (items.length)
        replacePlanned(items.map((item) => ({ ...unmarked(item), submitted_at: at })));
}
