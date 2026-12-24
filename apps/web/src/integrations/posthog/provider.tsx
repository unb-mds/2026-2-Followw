import type { CaptureResult } from 'posthog-js';
import type { ReactNode } from 'react';

import { PostHogProvider as BasePostHogProvider } from '@posthog/react';
import { posthog } from 'posthog-js';

export function filterPostHogEvent(event: CaptureResult, href: string) {
    const urls = [href, event.properties.$current_url, event.properties.$referrer];
    for (const value of urls) {
        if (typeof value !== 'string') continue;
        try {
            const { pathname } = new URL(value, href);
            if (/^\/(?:autorizar|login|excluir-conta)(?:\/|$)/i.test(pathname)) return null;
        } catch {
            continue;
        }
    }
    return event;
}

if (typeof window !== 'undefined' && import.meta.env.VITE_POSTHOG_KEY) {
    posthog.init(import.meta.env.VITE_POSTHOG_KEY, {
        api_host: import.meta.env.VITE_POSTHOG_HOST || 'https://us.i.posthog.com',
        person_profiles: 'identified_only',
        cross_subdomain_cookie: false,
        disable_surveys: true,
        before_send: (event) => filterPostHogEvent(event, window.location.href),
        capture_performance: {
            web_vitals: true,
            web_vitals_attribution: ['INP', 'LCP']
        },
        defaults: '2026-08-30'
    });
}

interface PostHogProviderProps {
    children: ReactNode;
}

export default function PostHogProvider({ children }: PostHogProviderProps) {
    return <BasePostHogProvider client={posthog}>{children}</BasePostHogProvider>;
}
