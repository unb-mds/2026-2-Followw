import type { OwnedBadge } from '@followw/core/queries/followw-profile.ts';

import { afterAll, beforeAll, expect, test } from 'bun:test';

import { mockBrowserLayoutEffect } from '../../helpers/base-ui';
import { useDom } from '../../helpers/dom';

const dom = useDom();

let ProfileBadge: typeof import('#/components/profile/ProfileBadge').ProfileBadge;
let restoreLayoutEffect: (() => Promise<void>) | undefined;

beforeAll(async () => {
    restoreLayoutEffect = await mockBrowserLayoutEffect();
    ({ ProfileBadge } = await import('#/components/profile/ProfileBadge'));
});

afterAll(async () => {
    await restoreLayoutEffect?.();
});

const FOGUETE: OwnedBadge = {
    key: 'foguete',
    name: 'Foguete',
    description: 'Integralizou 20% no ano.',
    imageUrl: 'https://cdn.followw.app/badges/foguete.svg',
    iconUrl: 'https://cdn.followw.app/badges/foguete-icon.svg',
    color: 'oklch(0.63 0.241 18)',
    claimedAt: '2026-12-17T15:00:00Z'
};

test('sem emblema, nada aparece ao lado do nome', () => {
    const page = dom.testing.render(<ProfileBadge />);

    expect(page.container.innerHTML).toBe('');
});

test('exibe um único emblema inline sem lista e abre os detalhes com a data do resgate', async () => {
    const { fireEvent, waitFor } = dom.testing;
    const page = dom.testing.render(<ProfileBadge badge={FOGUETE} />);

    expect(page.queryByRole('list')).toBeNull();
    const icon = page.container.querySelector<HTMLElement>('[aria-hidden="true"]');
    expect(icon?.style.maskImage).toContain(FOGUETE.iconUrl);
    const trigger = page.getByRole('button', { name: 'Ver o emblema Foguete' });
    expect(trigger.className).toContain('inline-flex');
    expect(trigger.className).toContain('align-middle');
    expect(trigger.style.getPropertyValue('--badge-color')).toBe('oklch(0.63 0.241 18)');
    expect(trigger.style.color).toBe('');
    fireEvent.click(trigger);

    const details = await waitFor(() => page.getByRole('dialog'));
    expect(details.textContent).toContain('Integralizou 20% no ano.');
    expect(details.textContent).toContain('Resgatado em 17 de dezembro de 2026');
});
