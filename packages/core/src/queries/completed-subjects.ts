import type { components } from './schema.gen.ts';

import { api } from './api.ts';

export type CompletedSubject = components['schemas']['CompletedSubject'];
export type CompletedSubjects = Record<string, CompletedSubject>;

/** Aprovações, aproveitamentos e dispensas satisfazem requisitos. */
export const completedSubjectsQueryOptions = api.queryOptions('get', '/me/subjects');

export const completedCodes = (subjects: CompletedSubjects) => new Set(Object.keys(subjects));

export const creditedCodes = (subjects: CompletedSubjects) =>
    new Set(Object.keys(subjects).filter((code) => subjects[code].status !== 'dispensed'));
