import { wrappedYear } from '@followw/core/lib/wrapped.ts';

/** PNG da prévia do link /wrapped; a mesma para todos, então pode ficar em cache. */
export async function wrappedShareResponse() {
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
    try {
        const image = new ImageResponse(
            <WrappedShareImage year={wrappedYear()} photo={wrappedSharePhoto} />,
            { width: 1200, height: 630, fonts: [...restaurantImageFonts, wrappedShareBlackFont] }
        );
        // Consome a renderização antes de responder para não cachear uma falha do renderer.
        return new Response(await image.arrayBuffer(), {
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
