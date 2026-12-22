import type { Requirements } from '../queries/subjects.ts';

type Reference = NonNullable<Requirements[number][number]['subject']>;
type Named = Pick<Reference, 'code' | 'name'>;

export type DisplayRequirements = (Requirements[number][number] & { showCode?: boolean })[][];

export function subjectLabel(
    name: string,
    { code, showCode }: { code: string; showCode?: boolean }
) {
    return showCode ? `${name}\u00a0·\u00a0${code}` : name;
}

function homonyms(items: Named[]) {
    const codes = new Map<string, string>();
    const repeated = new Set<string>();
    for (const { code, name } of items) {
        if (codes.has(name) && codes.get(name) !== code) repeated.add(name);
        codes.set(name, code);
    }
    return repeated;
}

function withCodes(groups: Requirements, repeated: Set<string>): DisplayRequirements {
    return groups.map((group) =>
        group.map((item) =>
            item.subject && repeated.has(item.subject.name) ? { ...item, showCode: true } : item
        )
    );
}

/** Mostra o código quando outra matéria das listas, ou a própria, tem o mesmo nome. */
export function labelHomonyms(lists: (Requirements | null | undefined)[], own: Partial<Named>) {
    const items: Named[] = lists.flatMap((list) =>
        (list ?? []).flat().flatMap((item) => item.subject ?? [])
    );
    if (own.code && own.name) items.push({ code: own.code, name: own.name });
    const repeated = homonyms(items);
    return lists.map((list) => (list ? withCodes(list, repeated) : null));
}

function representatives(items: Reference[]) {
    const groups: Reference[][] = [];
    const byCode = new Map<string, Reference>();
    for (const item of items) {
        if (byCode.has(item.code)) continue;
        // Equivalência direta entre todos os pares, sem inferir transitividade.
        const group = groups.find((members) =>
            members.every(
                (other) =>
                    other.name === item.name &&
                    item.same_name_equivalents?.includes(other.code) &&
                    other.same_name_equivalents?.includes(item.code)
            )
        );
        if (group) group.push(item);
        else groups.push([item]);
        byCode.set(item.code, group?.[0] ?? item);
    }
    return byCode;
}

export function displayUnlocks(items: Reference[]) {
    const unique = [...new Set(representatives(items).values())];
    const repeated = homonyms(unique);
    return unique.map(({ code, name }) => ({ code, name, showCode: repeated.has(name) }));
}

export function prerequisiteGroups(
    preferred: Requirements,
    all: Requirements | null | undefined,
    expanded: boolean
) {
    const groups = all && all.length > preferred.length ? [...preferred, ...all] : preferred;
    const refs = representatives(
        groups.flatMap((group) => group.flatMap((item) => item.subject ?? []))
    );
    const seen = new Set<string>();
    const recent: Requirements = [];
    const others: Requirements = [];
    groups.forEach((group, index) => {
        const distinct = new Map<string, Requirements[number][number]>();
        const repCounts = new Map<string, number>();
        for (const item of group) {
            if (distinct.has(item.code)) continue;
            distinct.set(item.code, item);
            const rep = refs.get(item.code)?.code ?? item.code;
            repCounts.set(rep, (repCounts.get(rep) ?? 0) + 1);
        }
        if (!distinct.size) return;
        const resolved = [...distinct.values()].map((item) => {
            const subject = refs.get(item.code);
            return subject && repCounts.get(subject.code) === 1
                ? { code: subject.code, subject }
                : item;
        });
        const key = [...distinct.values()]
            .map((item) => refs.get(item.code)?.code ?? item.code)
            .toSorted()
            .join('|');
        if (seen.has(key)) return;
        seen.add(key);
        (index < preferred.length ? recent : others).push(resolved);
    });
    const visible = expanded ? [...recent, ...others] : recent;
    const repeated = homonyms(visible.flat().flatMap((item) => item.subject ?? []));
    return { requirements: withCodes(visible, repeated), hasOthers: others.length > 0 };
}
