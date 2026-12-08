import type { Requirements } from '../../queries/subjects.ts';
import type { FlowEdge, FlowSubject } from './types.ts';

import { titleCase } from '../profile.ts';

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
export function requirementGroups(requirements: Requirements | null | undefined) {
    const groups = (requirements ?? [])
        .filter((group) => group.length)
        .map((group) =>
            group.map(({ code, subject }) => {
                const name = subject?.name.trim();
                return { code, name: name ? titleCase(name) : code };
            })
        );
    return groups.length ? groups : null;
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
