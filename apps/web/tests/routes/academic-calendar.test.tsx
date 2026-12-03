import { expect, test } from 'bun:test';
import { createElement } from 'react';

import { Route } from '#/routes/_app/calendario-academico';

import { callRoute, runLoader } from '../helpers/route';
import { renderWithRouter } from '../helpers/router';

test('o calendário acadêmico é uma página independente com retorno e título próprios', async () => {
    const result = await runLoader(Route, {});
    expect(result.now.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(Route.options.staticData?.hideNavigation).toBe(true);
    expect(callRoute(Route.options.head)).toMatchObject({
        meta: [{ title: 'Calendário acadêmico | Followw' }]
    });
    const header = Route.options.staticData!.header!;
    const html = renderWithRouter(createElement(header));
    expect(html).toContain('Calendário acadêmico');
    expect(html).toContain('href="/"');
});
