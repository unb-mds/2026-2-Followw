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
        const { render, screen, fireEvent } = dom.testing;
        render(<LoginPrivacyInfo />);

        const trigger = screen.getByRole('button', {
            name: 'Por que pedimos a senha do SIGAA?'
        });
        fireEvent.click(trigger);

        expect(
            await screen.findByRole('heading', { name: 'Por que pedimos a senha do SIGAA?' })
        ).toBeTruthy();
        expect(screen.getByText(/não oferecem login oficial/i)).toBeTruthy();
        expect(screen.getByText(/AES-256-GCM/i)).toBeTruthy();
    });
});
