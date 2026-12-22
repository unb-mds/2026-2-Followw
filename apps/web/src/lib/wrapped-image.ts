import type { Wrapped } from '@followw/core/lib/wrapped.ts';

import { wrappedCourseLabel } from '@followw/core/lib/wrapped.ts';

import { personaSvg } from '#/components/wrapped/PersonaArt';
import { canvasToPng, ellipsize, resolvedThemeColors } from '#/lib/canvas';
import { saveFile } from '#/lib/download';
import { proxiedImage } from '#/lib/image-proxy';

// Formato de story (9:16), o mesmo das redes sociais.
const WIDTH = 1080;
const HEIGHT = 1920;
const CARD = { x: 105, y: 474, width: 870, height: 972 };
const CARD_PADDING = 32;
const INNER = CARD.x + CARD_PADDING;
const INNER_WIDTH = CARD.width - 2 * CARD_PADDING;
const COLUMN_GAP = 22;
const COLUMN_WIDTH = (INNER_WIDTH - COLUMN_GAP) / 2;
export const WRAPPED_WATERMARK = 'followw.app/wrapped';
const WATERMARK_SIZE = 28;
const WATERMARK_WEIGHT = 700;
const WATERMARK_SPACING = 0.7;

function drawWatermark(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    ink: string,
    address = WRAPPED_WATERMARK
) {
    ctx.fillStyle = ink;
    ctx.textAlign = 'center';
    ctx.font = `${WATERMARK_WEIGHT} ${WATERMARK_SIZE}px ${getComputedStyle(document.body).fontFamily || 'sans-serif'}`;
    ctx.letterSpacing = `${WATERMARK_SPACING}px`;
    ctx.fillText(address, width / 2, height - 64);
}

function loadImage(src: string) {
    return new Promise<HTMLImageElement | null>((resolve) => {
        const image = new Image();
        image.addEventListener('load', () => resolve(image), { once: true });
        image.addEventListener('error', () => resolve(null), { once: true });
        image.src = src;
    });
}

const number = (value: number) => value.toLocaleString('pt-BR');

export function wrappedStats(wrapped: Wrapped) {
    return [
        { label: 'Matérias', value: number(wrapped.subjects.count) },
        wrapped.attendance && {
            label: 'Presenças',
            value: number(wrapped.attendance.presences)
        },
        wrapped.attendance && { label: 'Frequência', value: `${wrapped.attendance.percentage}%` },
        wrapped.classmates && { label: 'Colegas', value: number(wrapped.classmates.total) }
    ].filter((stat) => !!stat);
}

export function classmateName(name: string) {
    const words = name.trim().split(/\s+/);
    return words.length > 1 ? `${words[0]} ${words.at(-1)}` : words[0];
}

export function wrappedColumns(wrapped: Wrapped) {
    return [
        {
            title: 'Parceiros de turma',
            items:
                wrapped.classmates?.top.slice(0, 3).map((person) => ({
                    key: person.key,
                    label: classmateName(person.name)
                })) ?? []
        },
        {
            title: 'Professores favoritos',
            items: wrapped.professors.map((person) => ({
                key: person.key,
                label: person.name
            }))
        }
    ].filter((column) => column.items.length > 0);
}

/** PNG do resumo do Wrapped, com a marca d'água do Followw no rodapé. */
export async function createWrappedPng(
    wrapped: Wrapped,
    persona: Wrapped['persona'] | undefined
): Promise<Blob> {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Não foi possível gerar a imagem do Wrapped.');
    await document.fonts.ready;
    const color = resolvedThemeColors();
    const [photo, art] = await Promise.all([
        wrapped.photo ? loadImage(proxiedImage(wrapped.photo)) : null,
        persona
            ? loadImage(
                  `data:image/svg+xml,${encodeURIComponent(personaSvg(persona.key, 'white'))}`
              )
            : null
    ]);

    const ink = color('--color-wrapped-ink');
    const family = getComputedStyle(document.body).fontFamily || 'sans-serif';
    const font = (size: number, weight: number, spacing = 0) => {
        ctx.font = `${weight} ${size}px ${family}`;
        ctx.letterSpacing = `${spacing}px`;
    };
    const text = (value: string, x: number, y: number, max?: number) => {
        if (max === undefined) ctx.fillText(value, x, y);
        else ctx.fillText(value, x, y, max);
    };
    const truncate = (value: string, max: number) =>
        ellipsize(value, (candidate) => ctx.measureText(candidate).width <= max);
    const twoLines = (value: string, x: number, y: number, max: number, lineHeight: number) => {
        if (ctx.measureText(value).width <= max) {
            text(value, x, y);
            return;
        }

        const words = value.split(' ');
        let end = words.length - 1;
        while (end > 1 && ctx.measureText(words.slice(0, end).join(' ')).width > max) end--;
        if (end === 0) {
            text(value, x, y, max);
            return;
        }
        text(words.slice(0, end).join(' '), x, y, max);
        text(words.slice(end).join(' '), x, y + lineHeight, max);
    };

    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    ctx.fillStyle = color('--color-wrapped-black');
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    drawFlare(ctx, 0, 'rgba(60, 60, 255, 0.3)');
    drawFlare(ctx, HEIGHT, 'rgba(40, 190, 90, 0.25)');
    const grain = noisePattern(ctx);
    if (grain) {
        ctx.globalAlpha = 0.06;
        ctx.fillStyle = grain;
        ctx.fillRect(0, 0, WIDTH, HEIGHT);
        ctx.globalAlpha = 1;
    }
    ctx.textBaseline = 'alphabetic';

    // cartaz de papel rasgado, preso com fita
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
    ctx.shadowBlur = 40;
    ctx.shadowOffsetY = 16;
    ctx.fillStyle = color('--color-wrapped-paper');
    tornRect(ctx, CARD);
    ctx.fill();
    ctx.restore();
    const tape = color('--color-wrapped-tape');
    drawTape(ctx, CARD.x + 40, CARD.y - 10, 220, -0.2, tape);
    drawTape(ctx, CARD.x + CARD.width - 40, CARD.y - 4, 220, 0.2, tape);

    drawPortrait(
        ctx,
        photo,
        wrapped.firstName,
        { x: INNER, y: CARD.y + 32, width: 176, height: 234 },
        ink
    );
    ctx.fillStyle = ink;
    const profileX = INNER + 210;
    const profileWidth = INNER_WIDTH - 210;
    font(26, 800, 2.5);
    text(`WRAPPED ${wrapped.year}`, profileX, CARD.y + 108);
    font(64, 900, -2);
    text(wrapped.firstName, profileX, CARD.y + 172, profileWidth);
    const courseLabel = wrappedCourseLabel(wrapped);
    if (courseLabel) {
        font(29, 500);
        twoLines(courseLabel, profileX, CARD.y + 215, profileWidth, 31);
    }

    let y = CARD.y + 324;
    const columns = wrappedColumns(wrapped);
    if (columns.length) {
        columns.forEach((column, index) => {
            const x = INNER + index * (COLUMN_WIDTH + COLUMN_GAP);
            ctx.globalAlpha = 0.7;
            font(26, 700);
            text(column.title, x, y, COLUMN_WIDTH);
            ctx.globalAlpha = 1;
            font(29, 800);
            column.items.forEach((item, position) =>
                text(
                    truncate(`${position + 1}  ${item.label}`, COLUMN_WIDTH),
                    x,
                    y + 44 + position * 52
                )
            );
        });
        y += 218;
    }

    wrappedStats(wrapped).forEach((stat, index) => {
        const x = INNER + (index % 2) * (COLUMN_WIDTH + COLUMN_GAP);
        const top = y + Math.floor(index / 2) * 118;
        ctx.globalAlpha = 0.7;
        font(26, 700);
        text(stat.label, x, top, COLUMN_WIDTH);
        ctx.globalAlpha = 1;
        font(54, 900, -1.5);
        text(stat.value, x - 3, top + 58, COLUMN_WIDTH);
    });

    const pill = {
        x: INNER,
        y: CARD.y + CARD.height - CARD_PADDING - 150,
        width: INNER_WIDTH,
        height: 150
    };
    const icon = 96;
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.roundRect(pill.x, pill.y, pill.width, pill.height, 32);
    ctx.fill();
    const iconX = pill.x + pill.width - icon - 20;
    if (art) ctx.drawImage(art, iconX, pill.y + (pill.height - icon) / 2, icon, icon);
    const label = pill.x + 28;
    ctx.fillStyle = 'white';
    font(24, 700);
    text('Personalidade', label, pill.y + 49);
    font(39, 900);
    twoLines(
        persona?.title ?? 'Não definida',
        label,
        pill.y + 102,
        (art ? iconX : pill.x + pill.width) - 18 - label,
        34
    );

    drawWatermark(ctx, WIDTH, HEIGHT, 'white');

    return canvasToPng(canvas, 'Não foi possível gerar a imagem do Wrapped.');
}

/** Granulado fixo, ladrilhado sobre o fundo. */
function noisePattern(ctx: CanvasRenderingContext2D) {
    const tile = document.createElement('canvas');
    tile.width = 256;
    tile.height = 256;
    const tctx = tile.getContext('2d');
    if (!tctx) return null;
    const data = tctx.createImageData(256, 256);
    for (let index = 0; index < 256 * 256; index++) {
        const value = (Math.sin(index * 12.9898) * 43758.5453) % 1;
        const offset = index * 4;
        data.data[offset] = 255;
        data.data[offset + 1] = 255;
        data.data[offset + 2] = 255;
        data.data[offset + 3] = Math.abs(value) * 255;
    }
    tctx.putImageData(data, 0, 0);
    return ctx.createPattern(tile, 'repeat');
}

/** Mancha de luz suave, mais forte no centro. */
function drawFlare(ctx: CanvasRenderingContext2D, y: number, color: string) {
    const gradient = ctx.createRadialGradient(WIDTH / 2, y, 0, WIDTH / 2, y, 760);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, 'transparent');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
}

// deslocamento pseudoaleatório e estável da borda rasgada
const jitter = (index: number) => Math.sin(index * 12.9898) * 7;

/** Retângulo com as bordas rasgadas, sempre igual para a mesma caixa. */
function tornRect(
    ctx: CanvasRenderingContext2D,
    box: { x: number; y: number; width: number; height: number }
) {
    const step = 36;
    const edge = (from: [number, number], to: [number, number], normal: [number, number]) => {
        const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
        const count = Math.max(1, Math.round(length / step));
        for (let index = 1; index <= count; index++) {
            const t = index / count;
            const offset = index === count ? 0 : jitter(index + from[0] + from[1]);
            ctx.lineTo(
                from[0] + (to[0] - from[0]) * t + normal[0] * offset,
                from[1] + (to[1] - from[1]) * t + normal[1] * offset
            );
        }
    };
    const { x, y, width, height } = box;
    ctx.beginPath();
    ctx.moveTo(x, y);
    edge([x, y], [x + width, y], [0, 1]);
    edge([x + width, y], [x + width, y + height], [-1, 0]);
    edge([x + width, y + height], [x, y + height], [0, -1]);
    edge([x, y + height], [x, y], [1, 0]);
    ctx.closePath();
}

/** Fita adesiva com as pontas picotadas, centrada em (x, y). */
function drawTape(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    width: number,
    angle: number,
    color: string
) {
    const height = 64;
    const teeth = 5;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-width / 2, -height / 2);
    ctx.lineTo(width / 2, -height / 2);
    for (let index = 1; index <= teeth; index++)
        ctx.lineTo(width / 2 - (index % 2) * 10, -height / 2 + (height * index) / teeth);
    ctx.lineTo(-width / 2, height / 2);
    for (let index = teeth - 1; index >= 0; index--)
        ctx.lineTo(-width / 2 + (index % 2) * 10, -height / 2 + (height * index) / teeth);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
}

function drawPortrait(
    ctx: CanvasRenderingContext2D,
    photo: HTMLImageElement | null,
    name: string,
    box: { x: number; y: number; width: number; height: number },
    ink: string
) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.width, box.height, 32);
    ctx.clip();
    if (photo) {
        // corta a foto para preencher o quadro, como object-cover
        const scale = Math.max(box.width / photo.width, box.height / photo.height);
        const width = photo.width * scale;
        const height = photo.height * scale;
        ctx.drawImage(
            photo,
            box.x + (box.width - width) / 2,
            box.y + (box.height - height) / 2,
            width,
            height
        );
    } else {
        ctx.fillStyle = ink;
        ctx.globalAlpha = 0.15;
        ctx.fillRect(box.x, box.y, box.width, box.height);
        ctx.globalAlpha = 1;
        ctx.fillStyle = ink;
        ctx.textAlign = 'center';
        ctx.font = `900 72px ${getComputedStyle(document.body).fontFamily}`;
        ctx.fillText(name.slice(0, 1), box.x + box.width / 2, box.y + box.height / 2 + 26);
        ctx.textAlign = 'left';
    }
    ctx.restore();
}

const SVG_STYLE_PROPS = [
    'fill',
    'stroke',
    'stroke-width',
    'stroke-linecap',
    'stroke-linejoin',
    'fill-opacity',
    'stroke-opacity',
    'opacity'
] as const;

/** `html-to-image` clona `<svg>` direto sem copiar o CSS dos filhos; injeta inline na captura. */
function inlineSvgChildStyles(root: HTMLElement) {
    const restore: (() => void)[] = [];
    for (const element of root.querySelectorAll<SVGElement>('svg *')) {
        const computed = getComputedStyle(element);
        const previous = element.getAttribute('style');
        let changed = false;
        for (const prop of SVG_STYLE_PROPS) {
            if (element.style.getPropertyValue(prop)) continue;
            const value = computed.getPropertyValue(prop);
            if (!value) continue;
            element.style.setProperty(prop, value);
            changed = true;
        }
        if (changed) {
            restore.push(() => {
                if (previous === null) element.removeAttribute('style');
                else element.setAttribute('style', previous);
            });
        }
    }
    return () => {
        for (const undo of restore) undo();
    };
}

/** PNG do story na tela, com a marca d'água no rodapé. */
export async function createStoryPng(
    node: HTMLElement,
    light: boolean,
    address?: string
): Promise<Blob> {
    const { toCanvas } = await import('html-to-image');
    const restoreSvg = inlineSvgChildStyles(node);
    let canvas: HTMLCanvasElement;
    try {
        canvas = await toCanvas(node, {
            pixelRatio: WIDTH / node.offsetWidth,
            filter: (element) => !element.hasAttribute?.('data-wrapped-control'),
            // as fotos só diferem na query do proxy: sem ela no cache, todas viram a primeira
            includeQueryParams: true
        });
    } finally {
        restoreSvg();
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Não foi possível gerar a imagem do story.');
    const color = resolvedThemeColors();
    const ink = light ? color('--color-wrapped-ink') : 'white';
    drawWatermark(ctx, canvas.width, canvas.height, ink, address);
    return canvasToPng(canvas, 'Não foi possível gerar a imagem do story.');
}

/** Compartilha o PNG pela folha do sistema ou, sem suporte a arquivos, baixa a imagem. */
export async function shareImage(
    blob: Blob,
    filename: string,
    title: string,
    text = WRAPPED_WATERMARK
) {
    const file = new File([blob], filename, { type: 'image/png' });
    if (!navigator.canShare?.({ files: [file] })) {
        saveFile(blob, filename);
        return;
    }
    await navigator.share({ files: [file], title, text }).catch((error: unknown) => {
        // fechar a folha de compartilhamento não é erro
        if (!(error instanceof DOMException && error.name === 'AbortError')) throw error;
    });
}
