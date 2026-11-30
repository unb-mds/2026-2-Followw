import type {
    EvaluationAnswers,
    InstitutionalQuestionnaire
} from '@followw/core/queries/institutional-evaluations.ts';
import type { Middleware } from 'openapi-fetch';

import { apiClient } from '@followw/core/queries/client.ts';
import { questionnaireQueryOptions } from '@followw/core/queries/institutional-evaluations.ts';
import { meQueryOptions, type UserProfile } from '@followw/core/queries/me.ts';
import {
    classrooms,
    questionnaire
} from '@followw/core/tests/lib/institutional-evaluation/fakes.ts';
import { QueryClient, QueryClientProvider, useSuspenseQuery } from '@tanstack/react-query';
import {
    RouterProvider,
    createMemoryHistory,
    createRootRoute,
    createRouter
} from '@tanstack/react-router';
import { afterAll, afterEach, beforeAll } from 'bun:test';

import { mockBrowserLayoutEffect } from '../../helpers/base-ui';
import { useDom } from '../../helpers/dom';

export const evaluationUser: UserProfile = {
    registration: '202600001',
    name: 'Discente',
    photo: null,
    bio: null,
    unit: null,
    course: null,
    entry_semester: null,
    integralization: null,
    workload: null,
    period_max_workload: null,
    ira: null,
    mp: null,
    level: 'Graduação'
};

export function setupEvaluationTest() {
    const dom = useDom();
    let EvaluationForm: typeof import('#/components/institutional-evaluation/EvaluationForm').EvaluationForm;
    let restore: (() => Promise<void>) | undefined;
    const cleanups: (() => void)[] = [];
    beforeAll(async () => {
        restore = await mockBrowserLayoutEffect();
        ({ EvaluationForm } = await import('#/components/institutional-evaluation/EvaluationForm'));
    });
    afterEach(() => {
        for (const cleanup of cleanups.splice(0)) cleanup();
    });
    afterAll(async () => {
        await restore?.();
    });

    async function render(
        data = questionnaire(),
        respond?: (method: string) => Response | Promise<Response>
    ) {
        const client = new QueryClient({
            defaultOptions: { queries: { staleTime: Infinity }, mutations: { retry: false } }
        });
        client.setQueryData(meQueryOptions.queryKey, evaluationUser);
        const options = questionnaireQueryOptions(data.evaluation.sigaa_id);
        client.setQueryData(options.queryKey, data);
        const writes: { method: string; body: { answers: EvaluationAnswers } }[] = [];
        let checks = 0;
        const middleware: Middleware = {
            onRequest: async ({ request }) => {
                const body: { answers: EvaluationAnswers } = await request.json();
                writes.push({ method: request.method, body });
                if (respond) return respond(request.method);
                if (request.method === 'POST')
                    return Response.json({ confirmation: 'Avaliação finalizada com sucesso.' });
                const saved: InstitutionalQuestionnaire = structuredClone(data);
                for (const target of saved.targets)
                    for (const question of target.questions) {
                        if (Object.hasOwn(body.answers, question.field))
                            question.answer = body.answers[question.field] ?? null;
                    }
                for (const comment of saved.comments) {
                    if (Object.hasOwn(body.answers, comment.field))
                        comment.text = body.answers[comment.field] ?? null;
                    if (
                        comment.instructor_field &&
                        Object.hasOwn(body.answers, comment.instructor_field)
                    )
                        comment.instructor_answer = body.answers[comment.instructor_field] ?? null;
                }
                return Response.json(saved);
            }
        };
        apiClient.use(middleware);
        function FormPage() {
            const { data: current } = useSuspenseQuery(options);
            return (
                <EvaluationForm
                    questionnaire={current}
                    classrooms={classrooms()}
                    onCheck={async () => {
                        checks++;
                        return true;
                    }}
                />
            );
        }
        const router = createRouter({
            routeTree: createRootRoute({ component: FormPage }),
            history: createMemoryHistory()
        });
        await router.load();
        const page = dom.testing.render(
            <QueryClientProvider client={client}>
                <RouterProvider router={router} />
            </QueryClientProvider>
        );
        cleanups.push(() => {
            page.unmount();
            client.clear();
            apiClient.eject(middleware);
        });
        return {
            page,
            client,
            writes,
            get checks() {
                return checks;
            }
        };
    }
    const moods = [
        'Péssimo',
        'Péssimo',
        'Péssimo',
        'Ruim',
        'Ruim',
        'Regular',
        'Regular',
        'Bom',
        'Bom'
    ];
    function rate(page: Awaited<ReturnType<typeof render>>['page'], prompt: string, note: number) {
        const mood = moods[note] ?? 'Ótimo';
        dom.testing.fireEvent.click(page.getByRole('button', { name: `${mood}: ${prompt}` }));
        const chip = page.queryByRole('button', { name: `Nota ${note}: ${prompt}` });
        if (chip?.getAttribute('aria-pressed') === 'false') dom.testing.fireEvent.click(chip);
    }
    return { dom, render, rate };
}

export function controlValue(element: HTMLElement) {
    if (!('value' in element)) throw new Error('Elemento não é um campo de formulário');
    return element.value;
}
