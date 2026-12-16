import { afterAll, afterEach, beforeAll, describe, expect, mock, spyOn, test } from 'bun:test';

import { mockBrowserLayoutEffect } from '../../helpers/base-ui';
import { useDom } from '../../helpers/dom';

const dom = useDom();

let PrintPreview: typeof import('#/components/profile/PrintPreview').PrintPreview;
let restoreLayoutEffect: (() => Promise<void>) | undefined;
let urlSpies: { mockRestore: () => void }[] = [];

beforeAll(async () => {
    restoreLayoutEffect = await mockBrowserLayoutEffect();
    ({ PrintPreview } = await import('#/components/profile/PrintPreview'));
});

afterAll(async () => {
    await restoreLayoutEffect?.();
});

function stubObjectUrls() {
    const created = spyOn(URL, 'createObjectURL').mockReturnValue('blob:http://localhost/report');
    const revoked = spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    urlSpies = [created, revoked];
    return { created, revoked };
}

function getFrame(view: { getByTitle: (title: string) => HTMLElement }, title: string) {
    const element = view.getByTitle(title);
    if (!(element instanceof window.HTMLIFrameElement)) throw new Error('Esperava um iframe.');
    return element;
}

function getButton(view: { getByRole: (role: string, options: { name: RegExp }) => HTMLElement }) {
    const element = view.getByRole('button', { name: /Imprimir \/ Salvar PDF/i });
    if (!(element instanceof window.HTMLButtonElement)) throw new Error('Esperava um botão.');
    return element;
}

function stubFrame(
    iframe: HTMLIFrameElement,
    options: {
        width?: number;
        bottom?: number;
        brokenImage?: boolean;
        onPrint?: () => void;
        onFocus?: () => void;
    } = {}
) {
    const report = document.createElement('div');
    const width = options.width ?? 640;
    const bottom = options.bottom ?? 800;
    const rect: DOMRect = {
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        right: width,
        bottom,
        width,
        height: bottom,
        toJSON: () => ({})
    };
    report.getBoundingClientRect = () => rect;
    const body = document.createElement('body');
    body.appendChild(report);
    const images = options.brokenImage ? [{ naturalWidth: 0 }] : [{ naturalWidth: 40 }];
    Object.defineProperty(iframe, 'contentDocument', {
        configurable: true,
        value: { URL: 'blob:http://localhost/report', body, images }
    });
    Object.defineProperty(iframe, 'contentWindow', {
        configurable: true,
        value: {
            focus: options.onFocus ?? mock(),
            print: options.onPrint ?? mock()
        }
    });
}

describe('PrintPreview', () => {
    afterEach(() => {
        for (const spy of urlSpies) spy.mockRestore();
        urlSpies = [];
    });

    test('carrega blob em sandbox, ajusta título e foco ao imprimir e revoga URL ao desmontar', () => {
        const { created, revoked } = stubObjectUrls();
        const order: string[] = [];
        document.title = 'Perfil | Followw';
        let titleDuringPrint = '';
        const file = new Blob(['<html></html>'], { type: 'text/html' });
        const view = dom.testing.render(
            <PrintPreview title="Atestado de matrícula" file={file} onClose={mock()} />
        );

        const iframe = getFrame(view, 'Atestado de matrícula');
        expect(iframe.getAttribute('sandbox')).toBe('allow-same-origin allow-modals');
        expect(iframe.getAttribute('referrerpolicy')).toBe('no-referrer');
        expect(iframe.src).toBe('blob:http://localhost/report');
        expect(created).toHaveBeenCalledTimes(1);

        const printButton = getButton(view);
        expect(printButton.disabled).toBe(true);

        stubFrame(iframe, {
            onFocus: () => order.push('focus'),
            onPrint: () => {
                titleDuringPrint = document.title;
                order.push('print');
            }
        });
        dom.testing.fireEvent.load(iframe);

        expect(printButton.disabled).toBe(false);
        dom.testing.fireEvent.click(printButton);
        expect(order).toEqual(['focus', 'print']);
        expect(titleDuringPrint).toBe('Atestado de matrícula');
        expect(document.title).toBe('Perfil | Followw');

        view.unmount();
        expect(revoked).toHaveBeenCalledWith('blob:http://localhost/report');
    });

    test('exibe alerta e desativa impressão quando uma imagem do relatório não carrega', () => {
        stubObjectUrls();
        const file = new Blob(['<html></html>'], { type: 'text/html' });
        const view = dom.testing.render(
            <PrintPreview title="Minhas notas" file={file} onClose={mock()} />
        );

        const iframe = getFrame(view, 'Minhas notas');
        stubFrame(iframe, { brokenImage: true });
        dom.testing.fireEvent.load(iframe);

        expect(view.getByRole('alert').textContent).toContain('exibir o documento');
        expect(getButton(view).disabled).toBe(true);
    });

    test('exibe erro específico e restaura título quando a impressão falha', () => {
        stubObjectUrls();
        document.title = 'Perfil | Followw';
        const file = new Blob(['<html></html>'], { type: 'text/html' });
        const view = dom.testing.render(
            <PrintPreview title="Atestado de matrícula" file={file} onClose={mock()} />
        );

        const iframe = getFrame(view, 'Atestado de matrícula');
        stubFrame(iframe, {
            onPrint: () => {
                throw new Error('blocked');
            }
        });
        dom.testing.fireEvent.load(iframe);
        dom.testing.fireEvent.click(getButton(view));

        expect(view.getByRole('alert').textContent).toContain('janela de impressão');
        expect(getButton(view).disabled).toBe(false);
        expect(document.title).toBe('Perfil | Followw');
    });
});
