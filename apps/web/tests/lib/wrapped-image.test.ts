import { afterEach, describe, expect, mock, test } from 'bun:test';

import { useDom } from '../helpers/dom';

useDom();
afterEach(() => mock.restore());

const context = { font: '', letterSpacing: '', fillText: mock() };
const canvas = {
    width: 1080,
    height: 1920,
    getContext: () => context,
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

    test('o endereço é desenhado no rodapé com fonte menor', async () => {
        await createStoryPng(document.createElement('div'), false);

        expect(context.font).toContain('700 28px');
        expect(context.letterSpacing).toBe('0.7px');
        expect(context.fillText).toHaveBeenCalledWith('followw.app/wrapped', 540, 1856);
    });
});
