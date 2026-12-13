import { lookup } from 'node:dns/promises';
import { request } from 'node:https';
import { generateRequestDetails, type PushSubscription, type RequestDetails } from 'web-push';
import type { PushConfig } from '../../config/push-config';
import { assertPublicAddress } from '../messaging/link-preview-policy';
import { pushEndpoint } from './push-endpoint';

export type PushResult = { kind: 'sent' | 'gone' | 'rejected' | 'disabled' } | { kind: 'retry'; afterSeconds: number };
type Address = { address: string; family: number };
type Reply = { status: number; retryAfter?: string };
export interface PushNetwork {
  resolve(host: string): Promise<Address[]>;
  post(url: URL, address: Address, details: RequestDetails, signal: AbortSignal): Promise<Reply>;
}
const network: PushNetwork = {
  resolve: host => lookup(host, { all: true, verbatim: true }),
  post: (url, address, details, signal) => new Promise((resolve, reject) => {
    // Pin the checked numeric address; preserve Host and TLS name. No redirects/proxy.
    const req = request({ protocol: 'https:', hostname: address.address, family: address.family,
      servername: url.hostname, port: 443, path: url.pathname + url.search, method: 'POST',
      headers: { ...details.headers, Host: url.host }, agent: false, signal, maxHeaderSize: 16384,
    }, response => {
      // Only status/Retry-After are needed. Do not retain provider bodies/endpoints in errors.
      resolve({ status: response.statusCode ?? 0, retryAfter: response.headers['retry-after'] });
      response.destroy();
    });
    req.on('error', reject);
    req.end(details.body);
  }),
};
function abortable<T>(operation: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const aborted = () => reject(new Error('Push transport unavailable'));
    if (signal.aborted) { aborted(); return; }
    signal.addEventListener('abort', aborted, { once: true });
    operation.then(resolve, reject).finally(() => signal.removeEventListener('abort', aborted));
  });
}
export function pushResult(status: number, retryAfter?: string, now = Date.now()): PushResult {
  if (status >= 200 && status < 300) return { kind: 'sent' };
  if (status === 404 || status === 410) return { kind: 'gone' };
  if (status === 429 || status >= 500 || !status) {
    const delay = retryAfter && /^\d+$/.test(retryAfter) ? Number(retryAfter) : retryAfter ? (Date.parse(retryAfter) - now) / 1000 : 30;
    return { kind: 'retry', afterSeconds: Math.min(300, Math.max(1, Number.isFinite(delay) ? Math.ceil(delay) : 30)) };
  }
  return { kind: 'rejected' };
}

export class PushTransport {
  constructor(private readonly config?: PushConfig, private readonly transport: PushNetwork = network) {}

  async send(subscription: PushSubscription, deliveryId: string, ttl = 300): Promise<PushResult> {
    if (!this.config) return { kind: 'disabled' };
    let url: URL, details: RequestDetails;
    try {
      url = pushEndpoint(subscription.endpoint);
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(deliveryId) || !Number.isInteger(ttl) || ttl < 1 || ttl > 300) return { kind: 'rejected' };
      details = generateRequestDetails(subscription, JSON.stringify({ version: 1, deliveryId }), {
        vapidDetails: this.config, TTL: ttl, urgency: 'normal', contentEncoding: 'aes128gcm',
      });
    } catch { return { kind: 'rejected' }; }
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 5000);
    try {
      const addresses = await abortable(this.transport.resolve(url.hostname), controller.signal);
      if (!addresses.length) return { kind: 'retry', afterSeconds: 30 };
      for (const address of addresses) assertPublicAddress(address.address);
      const response = await abortable(this.transport.post(url, addresses[0], details, controller.signal), controller.signal);
      return pushResult(response.status, response.retryAfter);
    } catch { return { kind: 'retry', afterSeconds: 30 }; }
    finally { clearTimeout(timer); controller.abort(); }
  }
}
