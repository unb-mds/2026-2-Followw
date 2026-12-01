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
import { afterAll, afterEach, beforeAll, beforeEach, expect, spyOn } from 'bun:test';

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
    let EvaluationHeader: typeof import('#/components/institutional-evaluation/EvaluationHeader').EvaluationHeader;
    let PageStateProvider: typeof import('#/components/PageState').PageStateProvider;
    let restore: (() => Promise<void>) | undefined;
    let toast: typeof import('#/components/ui/toast').toast;
    let toasts: ReturnType<typeof spyOn>;
    const cleanups: (() => void)[] = [];
    beforeAll(async () => {
        restore = await mockBrowserLayoutEffect();
        ({ toast } = await import('#/components/ui/toast'));
        ({ EvaluationForm } = await import('#/components/institutional-evaluation/EvaluationForm'));
        ({ EvaluationHeader } =
            await import('#/components/institutional-evaluation/EvaluationHeader'));
        ({ PageStateProvider } = await import('#/components/PageState'));
    });
    beforeEach(() => {
        toasts = spyOn(toast, 'add');
    });
    afterEach(() => {
        toasts.mockRestore();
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
                <PageStateProvider page="/avaliacao-institucional/7">
                    <EvaluationHeader />
                    <EvaluationForm
                        questionnaire={current}
                        classrooms={classrooms()}
                        onCheck={async () => {
                            checks++;
                            return true;
                        }}
                    />
                </PageStateProvider>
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
            router,
            writes,
            get checks() {
                return checks;
            }
        };
    }
    function rate(page: Awaited<ReturnType<typeof render>>['page'], prompt: string, note: number) {
        const slider = page.getByRole('slider', { name: prompt });
        dom.testing.fireEvent.keyDown(slider, { key: 'Home' });
        for (let step = 0; step < note; step++)
            dom.testing.fireEvent.keyDown(slider, { key: 'ArrowRight' });
    }
    function toggleNotApplicable(page: Awaited<ReturnType<typeof render>>['page'], prompt: string) {
        const label = page
            .getByRole('checkbox', { name: `Não se aplica: ${prompt}` })
            .closest('label');
        if (!label) throw new Error('Label do "Não se aplica" ausente');
        dom.testing.fireEvent.click(label);
    }
    async function send(page: Awaited<ReturnType<typeof render>>['page']) {
        dom.testing.fireEvent.click(page.getByRole('button', { name: 'Enviar avaliação' }));
        dom.testing.fireEvent.click(await page.findByRole('button', { name: 'Confirmar envio' }));
    }
    async function toasted(type: 'success' | 'error', title: string) {
        await dom.testing.waitFor(() =>
            expect(toasts).toHaveBeenCalledWith(expect.objectContaining({ type, title }))
        );
        return toasts.mock.calls.at(-1)?.[0];
    }
    const saved = () => toasted('success', 'Rascunho salvo');
    return { dom, render, rate, toggleNotApplicable, send, saved, toasted };
}

export function controlValue(element: HTMLElement) {
    if (!('value' in element)) throw new Error('Elemento não é um campo de formulário');
    return element.value;
}

export function sliderControl(slider: HTMLElement) {
    const control = slider.closest('[data-slot="slider-control"]');
    if (!(control instanceof HTMLElement)) throw new Error('Controle da barra ausente');
    control.getBoundingClientRect = () => ({
        x: 0,
        y: 0,
        left: 0,
        right: 100,
        top: 0,
        bottom: 44,
        width: 100,
        height: 44,
        toJSON: () => ({})
    });
    control.setPointerCapture = () => {};
    control.hasPointerCapture = () => false;
    control.releasePointerCapture = () => {};
    return control;
}

export function completed() {
    const data = questionnaire();
    for (const target of data.targets)
        for (const question of target.questions) question.answer = '5';
    return data;
}
