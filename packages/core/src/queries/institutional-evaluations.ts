import { useQueryClient } from '@tanstack/react-query';

import type { components } from './schema.gen.ts';

import { api } from './api.ts';
import { meQueryOptions } from './me.ts';

export type InstitutionalQuestionnaire = components['schemas']['InstitutionalQuestionnaire'];
export type InstitutionalEvaluation = components['schemas']['InstitutionalEvaluation'];
export type EvaluationChoice = components['schemas']['InstitutionalEvaluationChoice'];
export type EvaluationAnswers = NonNullable<components['schemas']['EvaluationAnswers']['answers']>;

const privateQuery = {
    meta: { persist: false },
    gcTime: 5 * 60_000,
    refetchOnWindowFocus: false
};

export const evaluationsQueryOptions = api.queryOptions(
    'get',
    '/me/institutional-evaluations',
    {},
    privateQuery
);

export const questionnaireQueryOptions = (evaluationId: number) =>
    api.queryOptions(
        'get',
        '/me/institutional-evaluations/{evaluation_id}',
        { params: { path: { evaluation_id: evaluationId } } },
        privateQuery
    );

export function useEvaluationActions(id: number) {
    const queryClient = useQueryClient();
    const questionnaire = questionnaireQueryOptions(id);
    const writeOptions = {
        networkMode: 'always',
        retry: false,
        gcTime: 0,
        onMutate: () => queryClient.getQueryData(meQueryOptions.queryKey)?.registration
    } as const;
    const sameAccount = (registration: string | undefined) =>
        !!registration &&
        queryClient.getQueryData(meQueryOptions.queryKey)?.registration === registration;
    const save = api.useMutation('patch', '/me/institutional-evaluations/{evaluation_id}/draft', {
        ...writeOptions,
        onSuccess: (draft, _variables, registration) => {
            if (sameAccount(registration)) queryClient.setQueryData(questionnaire.queryKey, draft);
        }
    });
    const submit = api.useMutation('post', '/me/institutional-evaluations/{evaluation_id}/submit', {
        ...writeOptions,
        onSuccess: (_data, _variables, registration) => {
            if (!sameAccount(registration)) return;
            queryClient.setQueryData<InstitutionalEvaluation[]>(
                evaluationsQueryOptions.queryKey,
                (items) => items?.filter((item) => item.sigaa_id !== id)
            );
            void queryClient.invalidateQueries({ queryKey: evaluationsQueryOptions.queryKey });
            void queryClient.invalidateQueries({
                queryKey: questionnaire.queryKey,
                refetchType: 'none'
            });
        }
    });
    return { save, submit };
}
