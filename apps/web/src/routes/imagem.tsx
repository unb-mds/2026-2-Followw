import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/imagem')({
    server: {
        handlers: {
            GET: async ({ request }) => {
                const { imageProxyResponse } = await import('#/queries/image-proxy.server');
                return imageProxyResponse(request);
            }
        }
    }
});
