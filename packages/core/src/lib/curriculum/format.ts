import type { DisplayRequirements } from '../subject-display.ts';
import type { FlowEdge, FlowSubject } from './types.ts';

import { titleCase } from '../profile.ts';
import { subjectLabel } from '../subject-display.ts';

const numbers = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 10 });

export function creditText(hours: number | null | undefined, format: 'long' | 'short' = 'long') {
    if (hours == null || !Number.isFinite(hours)) return 'Créditos indisponíveis';
    const credits = hours / 15;
    return `${numbers.format(credits)} ${format === 'short' ? 'cr' : credits === 1 ? 'crédito' : 'créditos'}`;
}

export function hoursText(hours: number | null | undefined) {
    return hours == null ? 'Carga horária indisponível' : `${numbers.format(hours)} h`;
}

/** Alternativas (OU) de matérias (E), com o código quando falta o nome no catálogo. */
export function requirementGroups(requirements: DisplayRequirements | null | undefined) {
    const groups = new Map<string, { code: string; name: string }[]>();
    for (const group of requirements ?? []) {
        const items = new Map<string, { code: string; name: string }>();
        for (const { code, subject, showCode } of group) {
            if (items.has(code)) continue;
            const name = subject?.name.trim();
            const label = name ? titleCase(name) : code;
            items.set(code, { code, name: subjectLabel(label, { code, showCode }) });
        }
        if (!items.size) continue;
        const subjects = [...items.values()];
        const key = [...items.keys()].toSorted().join('|');
        if (!groups.has(key)) groups.set(key, subjects);
    }
    return groups.size ? [...groups.values()] : null;
}

export function edgeLabel(edge: FlowEdge, byCode: ReadonlyMap<string, FlowSubject>) {
    const corequisite = edge.kind === 'corequisite';
    const end = (code: string) => `${code} (${byCode.get(code)!.period}º semestre)`;
    return [
        `${end(edge.source)} ${corequisite ? '↔' : '→'} ${end(edge.target)}`,
        corequisite ? ': correquisito (cursar em conjunto)' : ': pré-requisito',
        edge.alternative ? `; alternativa ${edge.group}; E dentro do grupo, OU entre grupos` : ''
    ].join('');
}
