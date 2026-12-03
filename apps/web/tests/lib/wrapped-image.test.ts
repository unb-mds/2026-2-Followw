import { afterEach, describe, expect, mock, test } from 'bun:test';

import { useDom } from '../helpers/dom';

useDom();
afterEach(() => mock.restore());

const canvas = {
    width: 1080,
    height: 1920,
    getContext: () => ({ fillText: () => {} }),
    toBlob: (done: (blob: Blob) => void) => done(new Blob(['png'], { type: 'image/png' }))
};
const toCanvas = mock(async (_node: HTMLElement, _options: object) => canvas);
await mock.module('html-to-image', () => ({ toCanvas }));

const { createStoryPng } = await import('#/lib/wrapped-image');

describe('PNG do story', () => {
    test('fotos com o mesmo caminho do proxy não se repetem no cache da imagem', async () => {
        await createStoryPng(document.createElement('div'), false);

        expect(toCanvas.mock.calls[0][1]).toMatchObject({ includeQueryParams: true });
    });
});
