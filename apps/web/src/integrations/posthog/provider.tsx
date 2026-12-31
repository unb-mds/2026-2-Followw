import type { ReactNode } from 'react';

import { PostHogProvider as BasePostHogProvider } from '@posthog/react';
import { type PostHogConfig, posthog } from 'posthog-js';

// solto na URL ou codificado no `returnTo` do login (`%2F` é a barra)
const OAUTH_REQUEST = /(?:\/|2F)autorizar\b/i;

function isDeletionPage(value: unknown) {
    if (typeof value !== 'string') return false;
    try {
        return /^\/excluir-conta(?:\/|$)/i.test(new URL(value, window.location.href).pathname);
    } catch {
        return false;
    }
}

/** Remove os parâmetros das URLs com pedido OAuth, em qualquer campo do evento. */
function stripOAuthRequest(_key: string, value: unknown) {
    if (typeof value !== 'string' || !OAUTH_REQUEST.test(value)) return value;
    return value.split(/[?#]/, 1)[0];
}

export function createPostHogOptions(apiHost?: string): Partial<PostHogConfig> {
    return {
        api_host: apiHost || 'https://us.i.posthog.com',
        person_profiles: 'identified_only',
        cross_subdomain_cookie: false,
        autocapture: false,
        capture_dead_clicks: false,
        disable_surveys: true,
        disable_session_recording: true,
        before_send: (event) => {
            const { $current_url, $referrer } = event.properties;
            if ([window.location.href, $current_url, $referrer].some(isDeletionPage)) return null;
            return JSON.parse(JSON.stringify(event), stripOAuthRequest);
        },
        capture_performance: { web_vitals: true },
        defaults: 'latest'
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
