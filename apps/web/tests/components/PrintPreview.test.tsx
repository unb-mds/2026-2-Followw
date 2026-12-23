import { afterAll, afterEach, beforeAll, beforeEach, expect, mock, spyOn, test } from 'bun:test';

import { mockBrowserLayoutEffect } from '../helpers/base-ui';
import { useDom } from '../helpers/dom';

const dom = useDom();
const TITLE = 'Comprovante de matrícula';
const URL_PREVIEW = 'blob:http://localhost/documento';
const file = new Blob(['<html></html>'], { type: 'text/html' });

let PrintPreview: typeof import('#/components/PrintPreview').PrintPreview;
let restore: () => Promise<void>;
let revoke: ReturnType<typeof spyOn<typeof URL, 'revokeObjectURL'>>;
let create: ReturnType<typeof spyOn<typeof URL, 'createObjectURL'>>;

beforeAll(async () => {
    restore = await mockBrowserLayoutEffect();
    ({ PrintPreview } = await import('#/components/PrintPreview'));
});
afterAll(() => restore());
beforeEach(() => {
    create = spyOn(URL, 'createObjectURL').mockReturnValue(URL_PREVIEW);
    revoke = spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    document.title = 'Buscar | Followw';
});
afterEach(() => {
    dom.testing.cleanup();
    create.mockRestore();
    revoke.mockRestore();
});

/** O happy-dom não carrega o iframe: simula o documento já renderizado. */
function setup({ width = 640, print = () => {} } = {}) {
    const onClose = mock();
    const view = dom.testing.render(<PrintPreview file={file} title={TITLE} onClose={onClose} />);
    const frame = view.getByTitle(TITLE);
    const report = { getBoundingClientRect: () => ({ width, bottom: 800 }) };
    Object.defineProperty(frame, 'contentDocument', {
        configurable: true,
        value: { URL: URL_PREVIEW, body: { firstElementChild: report } }
    });
    Object.defineProperty(frame, 'contentWindow', { value: { focus: () => {}, print } });
    const button = () => view.getByRole('button', { name: 'Imprimir ou salvar PDF' });
    return { view, frame, button, onClose };
}

test('isola o documento sem scripts e libera a impressão só depois de carregar', () => {
    const { view, frame, button } = setup();

    expect(frame.getAttribute('src')).toBe(URL_PREVIEW);
    expect(frame.getAttribute('sandbox')).toBe('allow-same-origin allow-modals');
    expect(button().hasAttribute('disabled')).toBe(true);

    dom.testing.fireEvent.load(frame);

    expect(button().hasAttribute('disabled')).toBe(false);
    expect(frame.style.width).toBe('680px');
    expect(frame.style.transform).toBe('scale(1)');
    view.unmount();
    expect(revoke).toHaveBeenCalledWith(URL_PREVIEW);
});

test('usa o título do documento durante a impressão e restaura no afterprint', () => {
    const listeners = new Map<string, () => void>();
    const titles: string[] = [];
    const onClose = mock();
    const view = dom.testing.render(<PrintPreview file={file} title={TITLE} onClose={onClose} />);
    const frame = view.getByTitle(TITLE);
    Object.defineProperty(frame, 'contentDocument', {
        value: {
            URL: URL_PREVIEW,
            body: {
                firstElementChild: { getBoundingClientRect: () => ({ width: 640, bottom: 800 }) }
            }
        }
    });
    Object.defineProperty(frame, 'contentWindow', {
        value: {
            focus: () => {},
            print: () => titles.push(document.title),
            addEventListener: (event: string, listener: () => void) =>
                listeners.set(event, listener)
        }
    });
    dom.testing.fireEvent.load(frame);

    dom.testing.fireEvent.click(view.getByRole('button', { name: 'Imprimir ou salvar PDF' }));

    expect(titles).toEqual([TITLE]);
    expect(document.title).toBe(TITLE);
    listeners.get('afterprint')?.();
    expect(document.title).toBe('Buscar | Followw');
});

test('avisa quando o navegador não abre a impressão', () => {
    const { view, frame, button } = setup({
        print: () => {
            throw new Error('bloqueado');
        }
    });
    dom.testing.fireEvent.load(frame);

    dom.testing.fireEvent.click(button());

    expect(view.getByRole('alert').textContent).toContain('janela de impressão');
    expect(document.title).toBe('Buscar | Followw');
});

test('avisa quando o documento não aparece na prévia ou body está ausente', () => {
    const { view, frame, button } = setup({ width: 0 });

    dom.testing.fireEvent.load(frame);

    expect(view.getByRole('alert').textContent).toContain('exibir o documento');
    expect(button().hasAttribute('disabled')).toBe(true);

    Object.defineProperty(frame, 'contentDocument', {
        configurable: true,
        value: { URL: URL_PREVIEW, body: null }
    });
    dom.testing.fireEvent.load(frame);
    expect(view.getByRole('alert').textContent).toContain('exibir o documento');
});

test('reseta erro e tamanho ao trocar de arquivo', () => {
    const { view, frame, button, onClose } = setup({ width: 0 });
    dom.testing.fireEvent.load(frame);
    expect(view.getByRole('alert')).toBeTruthy();

    const nextFile = new Blob(['<html><body>ok</body></html>'], { type: 'text/html' });
    view.rerender(<PrintPreview file={nextFile} title={TITLE} onClose={onClose} />);
    expect(view.queryByRole('alert')).toBeNull();
    expect(button().hasAttribute('disabled')).toBe(true);
});
