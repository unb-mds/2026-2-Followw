import type { CatalogSubject } from './subjects.ts';

import { plural } from '../lib/plural.ts';

export type Recommendation = NonNullable<CatalogSubject['recommendation']>;

type Reason = Recommendation['reasons'][number];

const reasonLabels: Record<Reason['code'], (value: number) => string> = {
    required: () => 'Obrigatória',
    target_period: () => 'Próximo período do fluxo',
    overdue: () => 'Atrasada no fluxo',
    same_unit: () => 'Da sua unidade',
    chain_length: (value) => `Inicia uma cadeia de ${plural(value, 'semestre', 'semestres')}`,
    chain_width: (value) => `É pré-requisito de ${plural(value, 'disciplina', 'disciplinas')}`,
    hours: (value) => `Carga horária de ${plural(value, 'hora', 'horas')}`
};

export const reasonLabel = (reason: Reason) => reasonLabels[reason.code](reason.value ?? 0);

/** Sem texto, as abas mostram só o que o aluno pode cursar; com busca, toda a oferta. */
export function showRecommendations(
    user: { level: string } | null | undefined,
    search: { q: string }
) {
    return user?.level === 'Graduação' && !search.q.trim();
}
