import { wrappedYear } from '@followw/core/lib/wrapped.ts';

const renderedShares = new Map<number, Promise<ArrayBuffer>>();

function renderWrappedShare(year: number): Promise<ArrayBuffer> {
    const cached = renderedShares.get(year);
    if (cached) return cached;
    const pending = (async () => {
        const [
            { ImageResponse },
            { WrappedShareImage },
            { restaurantImageFonts },
            { wrappedShareBlackFont, wrappedSharePhoto }
        ] = await Promise.all([
            import('@vercel/og'),
            import('#/components/wrapped/WrappedShareImage'),
            import('#/lib/restaurant-image-fonts.server'),
            import('#/lib/wrapped-share-assets.server')
        ]);
        const image = new ImageResponse(
            <WrappedShareImage year={year} photo={wrappedSharePhoto} />,
            { width: 1200, height: 630, fonts: [...restaurantImageFonts, wrappedShareBlackFont] }
        );
        // Consome a renderização antes de responder para não cachear uma falha do renderer.
        return image.arrayBuffer();
    })();
    renderedShares.set(year, pending);
    void pending.catch(() => {
        if (renderedShares.get(year) === pending) renderedShares.delete(year);
    });
    return pending;
}

/** PNG da prévia do link /wrapped; a mesma para todos, então pode ficar em cache. */
export async function wrappedShareResponse() {
    try {
        const bytes = await renderWrappedShare(wrappedYear());
        return new Response(new Uint8Array(bytes), {
            headers: {
                'Content-Type': 'image/png',
                'Cache-Control': 'public, max-age=86400, s-maxage=86400'
            }
        });
    } catch (error) {
        console.error('Falha ao gerar a prévia do Wrapped:', error);
        return new Response('Não foi possível gerar a prévia do Wrapped.', {
            status: 503,
            headers: { 'Cache-Control': 'no-store' }
        });
    }
}
