import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

import { mockBrowserLayoutEffect } from '../../helpers/base-ui';
import { useDom } from '../../helpers/dom';

const dom = useDom();
let restoreLayoutEffect: (() => Promise<void>) | undefined;
let LoginPrivacyInfo: typeof import('#/components/auth/LoginPrivacyInfo').LoginPrivacyInfo;

beforeAll(async () => {
    restoreLayoutEffect = await mockBrowserLayoutEffect();
    ({ LoginPrivacyInfo } = await import('#/components/auth/LoginPrivacyInfo'));
});

afterAll(async () => {
    await restoreLayoutEffect?.();
});

describe('LoginPrivacyInfo', () => {
    test('explica na tela de login por que a senha do SIGAA é solicitada', async () => {
        const { render, fireEvent } = dom.testing;
        const page = render(<LoginPrivacyInfo />);

        const trigger = page.getByRole('button', {
            name: 'Por que pedimos a senha do SIGAA?'
        });
        fireEvent.click(trigger);

        expect(
            await page.findByRole('heading', { name: 'Por que pedimos a senha do SIGAA?' })
        ).toBeTruthy();
        expect(page.getByText(/não oferece um login oficial/i)).toBeTruthy();
        expect(page.getByText(/fica apenas no seu navegador/i)).toBeTruthy();
    });
});
