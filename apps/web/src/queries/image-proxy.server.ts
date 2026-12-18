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
const DEFAULT_CDN_URL = 'https://cdn.followw.app';
const ALLOWED_STATIC_ORIGINS = ['https://arquivos.unb.br'];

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

function parseIpv6Part(part: string): number[] | null {
    if (!part) return [];
    const tokens = part.split(':');
    const nums: number[] = [];
    for (const token of tokens) {
        if (!/^[0-9a-f]{1,4}$/.test(token)) return null;
        nums.push(Number.parseInt(token, 16));
    }
    return nums;
}

function parseIpv6Groups(ip: string): number[] | null {
    const clean = ip.toLowerCase().split('%')[0];
    let head = clean;
    const lastColon = clean.lastIndexOf(':');
    let ipv4Tail: number[] | null = null;
    if (lastColon !== -1 && clean.slice(lastColon + 1).includes('.')) {
        const ipv4 = clean.slice(lastColon + 1);
        const parts = ipv4.split('.').map(Number);
        if (parts.length !== 4 || parts.some((p) => Number.isNaN(p) || p < 0 || p > 255))
            return null;
        ipv4Tail = [(parts[0] << 8) | parts[1], (parts[2] << 8) | parts[3]];
        head = clean.slice(0, lastColon);
    }

    const targetLen = ipv4Tail ? 6 : 8;
    const halves = head.split('::');
    if (halves.length > 2) return null;

    const left = parseIpv6Part(halves[0]);
    if (!left) return null;
    let groups: number[];
    if (halves.length === 2) {
        const right = parseIpv6Part(halves[1]);
        if (!right) return null;
        const missing = targetLen - left.length - right.length;
        if (missing < 1) return null;
        groups = [...left, ...Array<number>(missing).fill(0), ...right];
    } else {
        if (left.length !== targetLen) return null;
        groups = left;
    }
    return ipv4Tail ? [...groups, ...ipv4Tail] : groups;
}

function isPrivateIpv6(ip: string): boolean {
    const groups = parseIpv6Groups(ip);
    if (!groups) return true;
    const [g0, g1] = groups;
    // permite apenas unicast global (2000::/3), excluindo faixas especiais/tunelamento
    if ((g0 & 0xe000) !== 0x2000) return true;
    // Teredo (2001::/32), benchmarking (2001:2::/48), Orchid (2001:10::/28), docs (2001:db8::/32)
    if (
        g0 === 0x2001 &&
        (g1 === 0x0000 || g1 === 0x0002 || (g1 & 0xfff0) === 0x0010 || g1 === 0x0db8)
    ) {
        return true;
    }
    // 6to4 (2002::/16) pode embutir qualquer IPv4 privado
    if (g0 === 0x2002) return true;
    return false;
}

function allowedOrigins(): Set<string> {
    const origins = new Set(ALLOWED_STATIC_ORIGINS);
    const cdn = process.env.CDN_URL?.trim() || DEFAULT_CDN_URL;
    try {
        const parsed = new URL(cdn);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
            origins.add(parsed.origin);
        }
    } catch {
        origins.add(DEFAULT_CDN_URL);
    }
    return origins;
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
        if (!allowedOrigins().has(url.origin)) return null;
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
    const ok = !!response && (response.ok || response.status === 504);
    void response?.body?.cancel();
    if (!ok) return false;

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

    // redirecionamentos seguidos à mão: cada destino passa pela allowlist, checagem de host e DNS
    let response: Response | undefined;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
        // oxlint-disable-next-line eslint/no-await-in-loop -- cada salto depende do anterior
        response = await globalThis
            .fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(8_000) })
            .catch(() => undefined);
        if (!response || response.status < 300 || response.status >= 400) break;
        void response.body?.cancel();
        if (hop === MAX_REDIRECTS) return failure(502, 'A imagem não respondeu.');
        // oxlint-disable-next-line eslint/no-await-in-loop -- redirecionamento validado antes do salto seguinte
        const next = await resolvePublicUrl(response.headers.get('location'), url, lookup);
        if (!next) return failure(400, 'Endereço de imagem inválido.');
        url = next;
    }

    if (!response?.ok) {
        void response?.body?.cancel();
        return failure(502, 'A imagem não respondeu.');
    }
    const type = response.headers.get('content-type') ?? '';
    if (!type.trim().toLowerCase().startsWith('image/')) {
        void response.body?.cancel();
        return failure(415, 'O endereço não é uma imagem.');
    }
    if (Number(response.headers.get('content-length') ?? 0) > MAX_BYTES) {
        void response.body?.cancel();
        return failure(413, 'Imagem grande demais.');
    }
    let body: Uint8Array<ArrayBuffer> | null;
    try {
        body = await readLimitedBody(response);
    } catch {
        return failure(502, 'A imagem não respondeu.');
    }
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
