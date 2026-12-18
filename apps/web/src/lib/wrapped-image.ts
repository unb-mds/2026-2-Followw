import type { Wrapped } from '@followw/core/lib/wrapped.ts';

import { wrappedCourseLabel } from '@followw/core/lib/wrapped.ts';

import logo from '#/assets/followw.svg?raw';
import { personaSvg } from '#/components/wrapped/PersonaArt';
import { canvasToPng, ellipsize, resolvedThemeColors } from '#/lib/canvas';
import { saveFile } from '#/lib/download';
import { proxiedImage } from '#/lib/image-proxy';

// Formato de story (9:16), o mesmo das redes sociais.
const WIDTH = 1080;
const HEIGHT = 1920;
const CARD = { x: 90, y: 480, width: 900, height: 1150 };
const INNER = CARD.x + 60;
export const WRAPPED_WATERMARK = 'FOLLOWW.APP/WRAPPED';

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
    persona = wrapped.persona,
    theme: 'light' | 'dark' = 'light'
): Promise<Blob> {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Não foi possível gerar a imagem do Wrapped.');
    await document.fonts.ready;
    const color = resolvedThemeColors();
    const [photo, mark, art] = await Promise.all([
        wrapped.photo ? loadImage(proxiedImage(wrapped.photo)) : null,
        loadImage(`data:image/svg+xml,${encodeURIComponent(logo)}`),
        loadImage(`data:image/svg+xml,${encodeURIComponent(personaSvg(persona.key, 'white'))}`)
    ]);

    const dark = theme === 'dark';
    const ink = color('--color-wrapped-ink');
    const cardInk = dark ? 'white' : ink;
    const family = getComputedStyle(document.body).fontFamily || 'sans-serif';
    const font = (size: number, weight: number, spacing = 0) => {
        ctx.font = `${weight} ${size}px ${family}`;
        ctx.letterSpacing = `${spacing}px`;
    };
    const fit = (text: string, max: number) =>
        ellipsize(text, (value) => ctx.measureText(value).width <= max);
    const text = (value: string, x: number, y: number, max = Infinity) =>
        ctx.fillText(fit(value, max), x, y);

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

    // cabeçalho
    ctx.fillStyle = 'white';
    font(34, 800, 8);
    text('FOLLOWW WRAPPED', 90, 160);
    font(240, 900, -8);
    text(String(wrapped.year), 80, 400);

    ctx.fillStyle = dark ? ink : 'white';
    ctx.beginPath();
    ctx.roundRect(CARD.x, CARD.y, CARD.width, CARD.height, 72);
    ctx.fill();

    drawPortrait(
        ctx,
        photo,
        wrapped.firstName,
        { x: INNER, y: 540, width: 180, height: 240 },
        cardInk
    );
    ctx.fillStyle = cardInk;
    font(26, 800, 6);
    text(`WRAPPED ${wrapped.year}`, 370, 600);
    font(84, 900, -2);
    text(wrapped.firstName, 366, 690, 560);
    const courseLabel = wrappedCourseLabel(wrapped);
    if (courseLabel) {
        font(32, 500);
        text(courseLabel, 370, 745, 560);
    }

    let y = 870;
    const columns = wrappedColumns(wrapped);
    if (columns.length) {
        columns.forEach((column, index) => {
            const x = INNER + index * 410;
            ctx.globalAlpha = 0.7;
            font(28, 700);
            text(column.title, x, y, 380);
            ctx.globalAlpha = 1;
            font(36, 900);
            column.items.forEach((item, position) =>
                text(`${position + 1}  ${item.label}`, x, y + 60 + position * 54, 380)
            );
        });
        y += 270;
    }

    wrappedStats(wrapped).forEach((stat, index) => {
        const x = INNER + (index % 2) * 410;
        const top = y + Math.floor(index / 2) * 160;
        ctx.globalAlpha = 0.7;
        font(28, 700);
        text(stat.label, x, top, 380);
        ctx.globalAlpha = 1;
        font(80, 900, -2);
        text(stat.value, x - 4, top + 84, 380);
    });

    const pill = { x: INNER, y: 1450, width: CARD.width - 120, height: 140 };
    const icon = 120;
    ctx.fillStyle = dark ? 'rgba(255, 255, 255, 0.1)' : ink;
    ctx.beginPath();
    ctx.roundRect(pill.x, pill.y, pill.width, pill.height, 36);
    ctx.fill();
    const iconX = pill.x + pill.width - icon - 16;
    const iconY = pill.y + (pill.height - icon) / 2;
    if (art) ctx.drawImage(art, iconX, iconY, icon, icon);
    const label = pill.x + 32;
    ctx.fillStyle = 'white';
    font(26, 700);
    text('Personalidade', label, pill.y + 50);
    font(50, 900);
    text(persona.title, label, pill.y + 110, iconX - 16 - label);

    // marca d'água
    if (mark) ctx.drawImage(mark, WIDTH / 2 - 36, 1690, 72, 72);
    ctx.fillStyle = 'white';
    ctx.textAlign = 'center';
    font(40, 800, 4);
    ctx.fillText(WRAPPED_WATERMARK, WIDTH / 2, 1830);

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

/** PNG do story na tela, com a marca d'água no rodapé. */
export async function createStoryPng(node: HTMLElement, light: boolean): Promise<Blob> {
    const { toCanvas } = await import('html-to-image');
    const canvas = await toCanvas(node, {
        pixelRatio: WIDTH / node.offsetWidth,
        filter: (element) => !element.hasAttribute?.('data-wrapped-control'),
        // as fotos só diferem na query do proxy: sem ela no cache, todas viram a primeira
        includeQueryParams: true
    });
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Não foi possível gerar a imagem do story.');
    const color = resolvedThemeColors();
    ctx.fillStyle = light ? color('--color-wrapped-ink') : 'white';
    ctx.textAlign = 'center';
    ctx.font = `800 36px ${getComputedStyle(document.body).fontFamily || 'sans-serif'}`;
    ctx.letterSpacing = '4px';
    ctx.fillText(WRAPPED_WATERMARK, canvas.width / 2, canvas.height - 64);
    return canvasToPng(canvas, 'Não foi possível gerar a imagem do story.');
}

/** Compartilha o PNG pela folha do sistema ou, sem suporte a arquivos, baixa a imagem. */
export async function shareImage(blob: Blob, filename: string, title: string) {
    const file = new File([blob], filename, { type: 'image/png' });
    if (!navigator.canShare?.({ files: [file] })) return saveFile(blob, filename);
    await navigator
        .share({ files: [file], title, text: 'followw.app/wrapped' })
        .catch((error: unknown) => {
            // fechar a folha de compartilhamento não é erro
            if (!(error instanceof DOMException && error.name === 'AbortError')) throw error;
        });
}
