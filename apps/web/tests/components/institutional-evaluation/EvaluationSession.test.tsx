import {
    evaluationsQueryOptions,
    questionnaireQueryOptions
} from '@followw/core/queries/institutional-evaluations.ts';
import { meQueryOptions, type UserProfile } from '@followw/core/queries/me.ts';
import { questionnaire } from '@followw/core/tests/lib/institutional-evaluation/fakes.ts';
import { expect, test } from 'bun:test';

import { evaluationUser, setupEvaluationTest } from './helpers';

const { dom, render } = setupEvaluationTest();

for (const method of ['PATCH', 'POST']) {
    for (const session of ['logout', 'outra conta']) {
        test(`${method} pendente não repõe dados da conta anterior após ${session}`, async () => {
            const data = questionnaire();
            const pending = Promise.withResolvers<Response>();
            const { page, client, writes } = await render(data, () => pending.promise);
            const options = questionnaireQueryOptions(data.evaluation.sigaa_id);
            dom.testing.fireEvent.keyDown(page.getByRole('slider', { name: 'Pergunta 1' }), {
                key: 'End'
            });
            if (method === 'PATCH')
                dom.testing.fireEvent.click(page.getByRole('button', { name: 'Salvar rascunho' }));
            else {
                dom.testing.fireEvent.click(page.getByRole('button', { name: 'Enviar avaliação' }));
                const dialog = await page.findByRole('alertdialog');
                dom.testing.fireEvent.click(
                    dom.testing.within(dialog).getByRole('button', { name: 'Confirmar envio' })
                );
            }
            await dom.testing.waitFor(() => expect(writes).toHaveLength(1));
            client.removeQueries({ queryKey: options.queryKey });
            client.setQueryData(meQueryOptions.queryKey, null);
            const other = questionnaire();
            other.targets[0].questions[0].answer = '3';
            other.comments[0].text = 'Comentário da outra conta';
            if (session === 'outra conta') {
                const otherUser: UserProfile = { ...evaluationUser, registration: '202600002' };
                client.setQueryData(meQueryOptions.queryKey, otherUser);
                client.setQueryData(options.queryKey, other);
                client.setQueryData(evaluationsQueryOptions.queryKey, [other.evaluation]);
            }
            pending.resolve(
                Response.json(method === 'PATCH' ? data : { confirmation: 'Envio confirmado.' })
            );
            await page.findByText(
                method === 'PATCH' ? 'Rascunho salvo no SIGAA' : 'Avaliação enviada'
            );
            expect(client.getQueryData(options.queryKey)).toEqual(
                session === 'outra conta' ? other : undefined
            );
            expect(client.getQueryData(evaluationsQueryOptions.queryKey)).toEqual(
                session === 'outra conta' ? [other.evaluation] : undefined
            );
            if (session === 'outra conta') {
                expect(client.getQueryState(options.queryKey)?.isInvalidated).toBe(false);
                expect(client.getQueryState(evaluationsQueryOptions.queryKey)?.isInvalidated).toBe(
                    false
                );
            }
            expect(writes).toHaveLength(1);
        });
    }
}
