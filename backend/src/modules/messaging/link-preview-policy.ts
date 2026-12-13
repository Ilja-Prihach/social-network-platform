import { isIP } from 'node:net';

const blockedV4 = [
  ['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],
  ['169.254.0.0',16],['172.16.0.0',12],['192.0.0.0',24],['192.0.2.0',24],
  ['192.88.99.0',24],['192.168.0.0',16],['198.18.0.0',15],['198.51.100.0',24],
  ['203.0.113.0',24],['224.0.0.0',4],['240.0.0.0',4],['168.63.129.16',32],
] as const;
const v4 = (value: string) => value.split('.').reduce((n, octet) => (n << 8) | Number(octet), 0) >>> 0;
const denied = () => new Error('Preview destination is unavailable');

export function assertPublicAddress(address: string): void {
  const family = isIP(address);
  if (family === 4) {
    const number = v4(address);
    if (blockedV4.some(([base, bits]) => (number >>> (32 - bits)) === (v4(base) >>> (32 - bits)))) throw denied();
    return;
  }
  if (family !== 6) throw denied();
  const normalized = new URL(`http://[${address}]/`).hostname.slice(1, -1);
  const [left, right] = normalized.split('::');
  const head = left ? left.split(':') : [];
  const tail = right ? right.split(':') : [];
  const words = right === undefined ? head : [...head, ...Array(8-head.length-tail.length).fill('0'), ...tail];
  const value = words.reduce((n, word) => (n << 16n) | BigInt(parseInt(word, 16)), 0n);
  // Only global unicast; transition/translation schemes cannot tunnel a forbidden IPv4.
  if (value >> 125n !== 1n || value >> 112n === 0x2002n || value >> 105n === 0x2001n << 7n ||
      value >> 96n === 0x20010db8n || value >> 108n === 0x3fff0n || value >> 112n === 0x3ffen) throw denied();
}

export function assertPreviewUrl(input: string): URL {
  if (input.length > 2048) throw denied();
  const url = new URL(input);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port) throw denied();
  const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase();
  if (isIP(host)) assertPublicAddress(host);
  else if (!host.includes('.') || /(?:^|\.)(?:localhost|local|internal|home|test|invalid|onion|example)$/.test(host)) throw denied();
  url.hash = '';
  return url;
}
