import { useQueryClient, type QueryClient } from '@tanstack/react-query';

import type { components } from './schema.gen.ts';

import { nowInBrasilia } from '../lib/schedule.ts';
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

const DAY = 24 * 60 * 60_000;

// Lista salva no aparelho e sem nova consulta enquanto houver período de resposta em aberto;
// a situação muda só por ação do aluno (envio) ou ao descobrir que já respondeu.
export const evaluationsQueryOptions = api.queryOptions(
    'get',
    '/me/institutional-evaluations',
    {},
    {
        refetchOnWindowFocus: false,
        staleTime: ({ state }) =>
            state.data?.some((item) => item.response_ends_on >= nowInBrasilia().date)
                ? Infinity
                : DAY
    }
);

/** Marca a avaliação como respondida no cache da lista, sem consultar a API. */
export function markEvaluationAnswered(queryClient: QueryClient, id: number) {
    queryClient.setQueryData<InstitutionalEvaluation[]>(evaluationsQueryOptions.queryKey, (items) =>
        items?.map((item) => (item.sigaa_id === id ? { ...item, answered: true } : item))
    );
}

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
            markEvaluationAnswered(queryClient, id);
            void queryClient.invalidateQueries({
                queryKey: questionnaire.queryKey,
                refetchType: 'none'
            });
        }
    });
    return { save, submit };
}
