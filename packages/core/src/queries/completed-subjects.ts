import type { components } from './schema.gen.ts';

import { api } from './api.ts';

export type CompletedSubject = components['schemas']['CompletedSubject'];
export type CompletedSubjects = Record<string, CompletedSubject>;

/** Aprovadas nas turmas e cumpridas no histórico: a única fonte das matérias concluídas. */
export const completedSubjectsQueryOptions = api.queryOptions('get', '/me/subjects');

export const completedCodes = (subjects: CompletedSubjects) => new Set(Object.keys(subjects));
