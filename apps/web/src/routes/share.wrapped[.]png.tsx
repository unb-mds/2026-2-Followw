import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/share/wrapped.png')({
    server: {
        handlers: {
            GET: async () => {
                const { wrappedShareResponse } = await import('#/lib/wrapped-share.server');
                return wrappedShareResponse();
            }
        }
    }
});
