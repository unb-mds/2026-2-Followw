import { describe, expect, test } from 'bun:test';

import { createPostHogOptions } from '#/integrations/posthog/provider';

describe('PostHogProvider', () => {
    test('desativa gravação de sessão (session replay) na configuração do PostHog', () => {
        const options = createPostHogOptions();

        expect(options.autocapture).toBe(false);
        expect(options.disable_session_recording).toBe(true);
        expect(options.disable_surveys).toBe(true);
    });
});
