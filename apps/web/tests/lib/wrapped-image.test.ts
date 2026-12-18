import { previewPersona, type Wrapped } from '@followw/core/lib/wrapped.ts';
import { afterEach, describe, expect, mock, spyOn, test } from 'bun:test';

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

const { createStoryPng, createWrappedPng } = await import('#/lib/wrapped-image');

function summaryCanvasMock() {
    const fillText = mock((_text: string, _x: number, _y: number) => {});
    const gradient = { addColorStop: mock(() => {}) };
    const ctx = {
        fillText,
        fillRect: mock(() => {}),
        clearRect: mock(() => {}),
        getImageData: mock(() => ({ data: new Uint8ClampedArray(4) })),
        createImageData: mock((w: number, h: number) => ({
            data: new Uint8ClampedArray(w * h * 4)
        })),
        putImageData: mock(() => {}),
        createPattern: mock(() => null),
        createRadialGradient: mock(() => gradient),
        save: mock(() => {}),
        restore: mock(() => {}),
        translate: mock(() => {}),
        rotate: mock(() => {}),
        clip: mock(() => {}),
        beginPath: mock(() => {}),
        moveTo: mock(() => {}),
        lineTo: mock(() => {}),
        closePath: mock(() => {}),
        roundRect: mock(() => {}),
        fill: mock(() => {}),
        drawImage: mock(() => {}),
        measureText: (value: string) => ({ width: value.length * 18 })
    };
    const prototype = Object.getPrototypeOf(document.createElement('canvas'));
    spyOn(prototype, 'getContext').mockReturnValue(ctx);
    spyOn(prototype, 'toBlob').mockImplementation((callback: BlobCallback) =>
        callback(new Blob(['png'], { type: 'image/png' }))
    );
    Object.defineProperty(document, 'fonts', {
        configurable: true,
        value: { ready: Promise.resolve() }
    });
    return { fillText };
}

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

    test('copia os estilos computados dos filhos de SVG durante a captura e restaura depois', async () => {
        const root = document.createElement('div');
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        svg.append(circle);
        root.append(svg);

        const computed = document.createElementNS('http://www.w3.org/2000/svg', 'circle').style;
        computed.setProperty('stroke', 'rgb(245, 200, 60)');
        const styleSpy = spyOn(globalThis, 'getComputedStyle').mockReturnValue(computed);
        let strokeDuringCapture = '';
        toCanvas.mockImplementationOnce(async (node) => {
            strokeDuringCapture =
                node.querySelector('circle')?.style.getPropertyValue('stroke') ?? '';
            return canvas;
        });

        await createStoryPng(root, false);
        styleSpy.mockRestore();

        expect(strokeDuringCapture).toBe('rgb(245, 200, 60)');
        expect(circle.getAttribute('style')).toBeNull();
    });
});

describe('PNG do resumo', () => {
    test('trunca nomes longos com reticências sem quebrar em duas linhas', async () => {
        const { fillText } = summaryCanvasMock();
        const wrapped: Wrapped = {
            year: 2026,
            campusYear: 2,
            firstName: 'Maria',
            photo: null,
            course: 'Engenharia',
            period: 3,
            subjects: { count: 5, hours: 300, semesters: ['2026.2'] },
            attendance: null,
            leastLoved: [],
            mostLoved: null,
            professors: [
                {
                    key: 'p1',
                    name: 'Professora Alexandrina Vasconcelos Montenegro',
                    photo: null,
                    classrooms: 2,
                    hours: 60,
                    subjects: ['Cálculo']
                }
            ],
            classmates: {
                total: 20,
                top: [
                    {
                        key: 'c1',
                        name: 'Constantinopla Albuquerque',
                        photo: null,
                        classrooms: 4,
                        hours: 0,
                        subjects: []
                    }
                ]
            },
            grades: null,
            integralization: null,
            courseProgress: null,
            persona: previewPersona('constante'),
            unlockedPersonas: [previewPersona('constante')],
            badges: [],
            badgeClaimed: false
        };

        await createWrappedPng(wrapped, undefined);

        const texts = fillText.mock.calls.map((call) => call[0]);
        const classmateLine = texts.find((value) => value.startsWith('1  Constantinopla'));
        const professorLine = texts.find((value) => value.startsWith('1  Professora'));
        expect(classmateLine?.endsWith('…')).toBe(true);
        expect(professorLine?.endsWith('…')).toBe(true);
        expect(texts.some((value) => value.includes('Montenegro'))).toBe(false);
        expect(texts.some((value) => value === 'Albuquerque')).toBe(false);
        expect(texts).not.toContain('2026');
        expect(texts).toContain('WRAPPED 2026');
    });
});
