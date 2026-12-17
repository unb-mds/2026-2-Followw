import { createHash } from 'node:crypto';
import { lookup as dnsLookup } from 'node:dns/promises';
import { isIP } from 'node:net';

import { clientIpHeaders } from '#/queries/client-ip.server';
import { ssrApiTarget } from '#/queries/ssr';

// mesmo nome de api/cookies.py
const SESSION_COOKIE = 'refresh_token';
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const SESSION_CACHE_TTL_MS = 5 * 60_000;
const SESSION_CACHE_MAX = 1000;

const PRIVATE_SUFFIX = /\.(localhost|local|internal|localdomain|home\.arpa)$/;

const verifiedSessions = new Map<string, number>();

export interface ImageProxyDeps {
    lookup?: (hostname: string) => Promise<string[]>;
    verifySession?: (request: Request, token: string) => Promise<boolean>;
}

function readCookie(header: string | null, name: string): string | null {
    if (!header) return null;
    for (const part of header.split(';')) {
        const index = part.indexOf('=');
        if (index === -1) continue;
        if (part.slice(0, index).trim() === name) {
            const value = part.slice(index + 1).trim();
            return value || null;
        }
    }
    return null;
}

function isPrivateIpv4(ip: string): boolean {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((part) => Number.isNaN(part) || part < 0 || part > 255))
        return true;
    const [a, b, c] = parts;
    return (
        a === 0 ||
        a === 10 ||
        a === 127 ||
        a >= 224 ||
        (a === 100 && b >= 64 && b <= 127) ||
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168) ||
        (a === 192 && b === 0 && (c === 0 || c === 2)) ||
        (a === 198 && (b === 18 || b === 19)) ||
        (a === 198 && b === 51 && c === 100) ||
        (a === 203 && b === 0 && c === 113)
    );
}

function isPrivateIpv6(ip: string): boolean {
    const normalized = ip.toLowerCase().split('%')[0];
    if (
        normalized === '::' ||
        normalized === '::1' ||
        normalized.startsWith('::ffff:') ||
        normalized.startsWith('64:ff9b:') ||
        normalized.startsWith('2001:db8:') ||
        /^(fc|fd|ff|fe[89ab])[0-9a-f]*:/.test(normalized)
    ) {
        return true;
    }
    // formas expandidas de :: e ::1 (ex.: 0:0:0:0:0:0:0:1)
    const groups = normalized.split(':').filter(Boolean);
    if (groups.every((group) => /^0+$/.test(group))) return true;
    return (
        groups.length === 8 &&
        groups.slice(0, 7).every((group) => /^0+$/.test(group)) &&
        /^0*1$/.test(groups[7])
    );
}

/** Hosts da rede interna ou reservada, que o proxy nunca consulta. */
export function isPrivateHost(hostname: string) {
    const host = hostname
        .toLowerCase()
        .replace(/^\[|\]$/g, '')
        .replace(/\.+$/, '');
    if (!host) return true;
    const version = isIP(host);
    if (version === 4) return isPrivateIpv4(host);
    if (version === 6) return isPrivateIpv6(host);
    if (!host.includes('.')) return true;
    return PRIVATE_SUFFIX.test(host);
}

function publicUrl(value: string | null | undefined, base?: URL) {
    if (!value) return null;
    try {
        const url = new URL(value, base);
        if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
        return isPrivateHost(url.hostname) ? null : url;
    } catch {
        return null;
    }
}

async function defaultLookup(hostname: string): Promise<string[]> {
    const records = await dnsLookup(hostname, { all: true, order: 'verbatim' });
    return records.map((record) => record.address);
}

async function resolvePublicUrl(
    value: string | null | undefined,
    base: URL | undefined,
    lookup: (hostname: string) => Promise<string[]>
): Promise<URL | null> {
    const url = publicUrl(value, base);
    if (!url) return null;
    const host = url.hostname.replace(/^\[|\]$/g, '');
    if (isIP(host)) return url;
    let addresses: string[];
    try {
        addresses = await lookup(host);
    } catch {
        return null;
    }
    if (!addresses.length || addresses.some((address) => isPrivateHost(address))) return null;
    return url;
}

async function defaultVerifySession(request: Request, token: string): Promise<boolean> {
    const key = createHash('sha256').update(token).digest('hex');
    const now = Date.now();
    const cachedUntil = verifiedSessions.get(key);
    if (cachedUntil !== undefined && cachedUntil > now) return true;

    const headers = clientIpHeaders(request);
    const cookie = request.headers.get('cookie');
    if (cookie) headers.set('cookie', cookie);
    headers.set('cache-control', 'only-if-cached');

    const check = (target: URL) =>
        globalThis.fetch(target, { headers, signal: AbortSignal.timeout(5_000) });

    let response: Response | undefined;
    try {
        response = await check(ssrApiTarget('/api/me', request.url));
    } catch {
        if (process.env.FOLLOWW_SSR_API_ORIGIN) {
            response = await check(new URL('/api/me', request.url)).catch(() => undefined);
        }
    }
    // 200 (perfil em cache) ou 504 (fora do cache): ambos confirmam JWE válido na API
    if (!response || (!response.ok && response.status !== 504)) return false;

    if (verifiedSessions.size >= SESSION_CACHE_MAX) {
        for (const [entry, expires] of verifiedSessions) {
            if (expires <= now) verifiedSessions.delete(entry);
        }
        if (verifiedSessions.size >= SESSION_CACHE_MAX) {
            const oldest = verifiedSessions.keys().next().value;
            if (oldest !== undefined) verifiedSessions.delete(oldest);
        }
    }
    verifiedSessions.set(key, now + SESSION_CACHE_TTL_MS);
    return true;
}

async function readLimitedBody(response: Response): Promise<Uint8Array<ArrayBuffer> | null> {
    if (!response.body) {
        const buffer = await response.arrayBuffer();
        return buffer.byteLength > MAX_BYTES ? null : new Uint8Array(buffer);
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    let exceeded = false;
    try {
        for (;;) {
            // oxlint-disable-next-line eslint/no-await-in-loop -- leitura sequencial do stream
            const { done, value } = await reader.read();
            if (done) break;
            total += value.byteLength;
            if (total > MAX_BYTES) {
                exceeded = true;
                break;
            }
            chunks.push(value);
        }
        if (exceeded) {
            await reader.cancel();
            return null;
        }
    } finally {
        reader.releaseLock();
    }
    const result = new Uint8Array(new ArrayBuffer(total));
    let offset = 0;
    for (const chunk of chunks) {
        result.set(chunk, offset);
        offset += chunk.byteLength;
    }
    return result;
}

const failure = (status: number, message: string) =>
    new Response(message, { status, headers: { 'cache-control': 'no-store' } });

/** Imagem de qualquer origem pública servida pela mesma origem, para o canvas poder lê-la. */
export async function imageProxyResponse(request: Request, deps: ImageProxyDeps = {}) {
    const token = readCookie(request.headers.get('cookie'), SESSION_COOKIE);
    if (!token) return failure(401, 'Entre no Followw para carregar a imagem.');

    const verifySession = deps.verifySession ?? defaultVerifySession;
    if (!(await verifySession(request, token))) {
        return failure(401, 'Entre no Followw para carregar a imagem.');
    }

    const lookup = deps.lookup ?? defaultLookup;
    let url = await resolvePublicUrl(
        new URL(request.url).searchParams.get('url'),
        undefined,
        lookup
    );
    if (!url) return failure(400, 'Endereço de imagem inválido.');

    // redirecionamentos seguidos à mão: cada destino passa pela checagem de host e DNS
    let response: Response | undefined;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
        // oxlint-disable-next-line eslint/no-await-in-loop -- cada salto depende do anterior
        response = await globalThis
            .fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(8_000) })
            .catch(() => undefined);
        if (!response || response.status < 300 || response.status >= 400) break;
        // oxlint-disable-next-line eslint/no-await-in-loop -- redirecionamento validado antes do salto seguinte
        const next = await resolvePublicUrl(response.headers.get('location'), url, lookup);
        if (!next) return failure(400, 'Endereço de imagem inválido.');
        url = next;
    }

    const type = response?.headers.get('content-type') ?? '';
    if (!response?.ok) return failure(502, 'A imagem não respondeu.');
    if (!type.startsWith('image/')) return failure(415, 'O endereço não é uma imagem.');
    if (Number(response.headers.get('content-length') ?? 0) > MAX_BYTES) {
        return failure(413, 'Imagem grande demais.');
    }
    const body = await readLimitedBody(response);
    if (!body) return failure(413, 'Imagem grande demais.');

    return new Response(body, {
        headers: {
            'content-type': type,
            'cache-control': 'private, max-age=86400',
            'x-content-type-options': 'nosniff',
            // um SVG aberto direto não roda script na origem do Followw
            'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox"
        }
    });
}
