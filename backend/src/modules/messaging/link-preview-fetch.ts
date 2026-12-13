import { request as httpRequest, type IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { assertPreviewUrl, assertPublicAddress } from './link-preview-policy';
export type PreviewNetwork = {
  resolve: (host: string) => Promise<{ address: string; family: number }[]>;
  connect: (url: URL, address: { address: string; family: number }, signal: AbortSignal) => Promise<IncomingMessage>;
};
const unavailable = () => new Error('Preview resource unavailable');
const networkDefaults: PreviewNetwork = {
  resolve: host => lookup(host, { all: true, verbatim: true }),
  connect: (url, address, signal) => new Promise((resolve, reject) => {
    // Connect to the checked numeric address: there is no second DNS lookup.
    const request = (url.protocol === 'https:' ? httpsRequest : httpRequest)({
      protocol: url.protocol, hostname: address.address, family: address.family,
      port: url.protocol === 'https:' ? 443 : 80,
      servername: isIP(url.hostname.replace(/^\[|\]$/g, '')) ? undefined : url.hostname,
      path: url.pathname + url.search, method: 'GET', agent: false, signal,
      maxHeaderSize: 16_384,
      headers: { Host: url.host, Accept: 'text/html,image/*', 'Accept-Encoding': 'identity', 'User-Agent': 'SocialNetwork-LinkPreview' },
    }, resolve);
    request.on('error', reject);
    request.end();
  }),
};

function abortable<T>(operation: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(unavailable());
    if (signal.aborted) { reject(unavailable()); return; }
    signal.addEventListener('abort', abort, { once: true });
    operation.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

let active = 0;
export async function fetchPreviewResource(input: string, kind: 'html' | 'image', network = networkDefaults): Promise<{ finalUrl: string; contentType: string; body: Buffer }> {
  if (active >= 4) throw unavailable();
  active++;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  const limit = kind === 'html' ? 512 * 1024 : 2 * 1024 * 1024;
  try {
    let url = assertPreviewUrl(input);
    for (let redirects = 0; redirects <= 3; redirects++) {
      const host = url.hostname.replace(/^\[|\]$/g, '');
      const addresses = isIP(host) ? [{ address: host, family: isIP(host) }] : await abortable(network.resolve(host), controller.signal);
      if (!addresses.length) throw unavailable();
      addresses.forEach(address => assertPublicAddress(address.address));
      const response = await abortable(network.connect(url, addresses[0], controller.signal), controller.signal);
      const abort = () => response.destroy(unavailable());
      controller.signal.addEventListener('abort', abort, { once: true });
      try {
        if (controller.signal.aborted) throw unavailable();
        if ([301,302,303,307,308].includes(response.statusCode ?? 0)) {
          if (redirects === 3 || !response.headers.location) throw unavailable();
          url = assertPreviewUrl(new URL(response.headers.location, url).href);
          continue;
        }
        const contentType = response.headers['content-type']?.toLowerCase() ?? '';
        if (response.statusCode !== 200 || !contentType.startsWith(kind === 'html' ? 'text/html' : 'image/') ||
            (kind === 'html' && /charset\s*=/.test(contentType) && !/charset\s*=\s*["']?(?:utf-8|utf8|us-ascii)(?:["';\s]|$)/.test(contentType)) ||
            (response.headers['content-encoding'] && response.headers['content-encoding'] !== 'identity')) throw unavailable();
        const chunks: Buffer[] = [];
        let length = 0;
        for await (const chunk of response) {
          const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          length += bytes.length;
          if (length > limit || controller.signal.aborted) throw unavailable();
          chunks.push(bytes);
        }
        if (controller.signal.aborted) throw unavailable();
        return { finalUrl: url.href, contentType, body: Buffer.concat(chunks, length) };
      } finally {
        controller.signal.removeEventListener('abort', abort);
        response.destroy();
      }
    }
    throw unavailable();
  } catch {
    throw unavailable();
  } finally {
    clearTimeout(timer);
    controller.abort();
    active--;
  }
}
