import type { ReactNode } from 'react';

import { PostHogProvider as BasePostHogProvider } from '@posthog/react';
import { type PostHogConfig, posthog } from 'posthog-js';

export function createPostHogOptions(apiHost?: string): Partial<PostHogConfig> {
    return {
        api_host: apiHost || 'https://us.i.posthog.com',
        person_profiles: 'identified_only',
        cross_subdomain_cookie: false,
        autocapture: false,
        disable_surveys: true,
        disable_session_recording: true,
        before_send: (event) => {
            const sensitivePath = /^\/(?:autorizar|login)(?:\/|$)/;
            return [
                window.location.href,
                event.properties.$current_url,
                event.properties.$referrer
            ].some((value) => {
                if (typeof value !== 'string') return false;
                try {
                    return sensitivePath.test(new URL(value, window.location.origin).pathname);
                } catch {
                    return false;
                }
            })
                ? null
                : event;
        },
        capture_performance: {
            web_vitals: true,
            web_vitals_attribution: ['INP', 'LCP']
        },
        defaults: '2026-08-30'
    };
}

if (typeof window !== 'undefined' && import.meta.env.VITE_POSTHOG_KEY) {
    posthog.init(
        import.meta.env.VITE_POSTHOG_KEY,
        createPostHogOptions(import.meta.env.VITE_POSTHOG_HOST)
    );
}

interface PostHogProviderProps {
    children: ReactNode;
}

export default function PostHogProvider({ children }: PostHogProviderProps) {
    return <BasePostHogProvider client={posthog}>{children}</BasePostHogProvider>;
}
