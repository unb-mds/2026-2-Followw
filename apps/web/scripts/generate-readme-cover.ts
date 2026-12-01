import { ImageResponse } from '@vercel/og';
import { createElement } from 'react';

const root = new URL('../../../', import.meta.url);
const original = await Bun.file(new URL('apps/web/src/assets/followw.svg', root)).text();
const viewBox = 'viewBox="0 0 4446 4446"';
if (!original.includes(viewBox)) throw new Error('A logo mudou; revise o enquadramento da capa.');
const logo = original.replace(viewBox, 'viewBox="552 1136 3340 2175"');
const font = await Bun.file(
    new URL(import.meta.resolve('@fontsource/dm-sans/files/dm-sans-latin-800-normal.woff'))
).arrayBuffer();
const response = new ImageResponse(
    createElement(
        'div',
        {
            style: {
                display: 'flex',
                width: '100%',
                height: '100%',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 64,
                background: '#0a0a0a',
                color: '#fafafa'
            }
        },
        createElement('img', {
            src: `data:image/svg+xml;base64,${Buffer.from(logo).toString('base64')}`,
            width: 256,
            height: (256 * 2175) / 3340
        }),
        createElement(
            'span',
            {
                style: {
                    fontFamily: 'DM Sans',
                    fontSize: 192,
                    fontWeight: 800,
                    letterSpacing: '-0.025em'
                }
            },
            'Followw'
        )
    ),
    {
        width: 3200,
        height: 800,
        fonts: [{ name: 'DM Sans', data: font, weight: 800, style: 'normal' }]
    }
);
await Bun.write(new URL('docs/assets/readme-cover.png', root), await response.arrayBuffer());
