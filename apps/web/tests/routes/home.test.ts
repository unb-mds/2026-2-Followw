import type { QueryKey } from '@tanstack/react-query';

import { nowInBrasilia } from '@followw/core/lib/schedule.ts';
import { describe, expect, test } from 'bun:test';

import { Route } from '#/routes/_app/index';

import { appPage } from '../components/back-to-today/helpers';
import { useDom } from '../helpers/dom';
import { fakeQueryClient, runLoader } from '../helpers/route';

const dom = useDom();

test('início exibe o rodapé do Followw sem a opção de suporte', async () => {
    const page = appPage({
        route: Route,
        path: '/',
        url: '/',
        loaderData: { now: nowInBrasilia() }
    });
    await page.router.load();
    const view = dom.testing.render(page.element);
    expect(view.getByRole('button', { name: 'Instagram' }).closest('footer')).toBeTruthy();
    expect(view.queryByRole('button', { name: 'Problemas e sugestões' })).toBeNull();
});

describe('tela inicial preservada', () => {
    test.each([
        null,
        { level: 'Graduação', unit: { id: 673, code: 'FCTE', name: 'CAMPUS UNB GAMA' } }
    ])('não consulta matérias com perfil %p', async (user) => {
        const paths: QueryKey[number][] = [];
        await runLoader(Route, {
            context: {
                queryClient: fakeQueryClient((queryKey) => {
                    paths.push(queryKey[1]);
                    return queryKey[1] === '/me' ? user : [];
                })
            }
        });
        expect(paths).toContain('/public/restaurant');
        expect(paths).not.toContain('/public/subjects');
        expect(paths).not.toContain('/classrooms');
        expect(paths.includes('/lessons')).toBe(Boolean(user));
    });
});
