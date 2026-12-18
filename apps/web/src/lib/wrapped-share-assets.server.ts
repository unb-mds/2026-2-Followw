import black from '@fontsource/dm-sans/files/dm-sans-latin-900-normal.woff?inline';

export const wrappedShareBlackFont = {
    name: 'DM Sans',
    data: Buffer.from(black.split(',')[1], 'base64'),
    weight: 900 as const,
    style: 'normal' as const
};
