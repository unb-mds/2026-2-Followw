import { expect, test } from 'bun:test';
import { renderToString } from 'react-dom/server';

import { desktopPage } from '../../helpers/desktop-page';

test('antes de hidratar, o HTML traz as duas navegações e o CSS mostra a da largura atual', async () => {
    const page = desktopPage('/', null);
    await page.router.load();
    const html = renderToString(page.element);
    const navs = [...html.matchAll(/<nav\b[^>]*class="([^"]*)"/g)].map(([, classes]) => classes);
    expect(navs).toHaveLength(2);
    expect(navs.filter((classes) => classes.split(' ').includes('max-lg:hidden'))).toHaveLength(1);
    expect(navs.filter((classes) => classes.split(' ').includes('lg:hidden'))).toHaveLength(1);
});
