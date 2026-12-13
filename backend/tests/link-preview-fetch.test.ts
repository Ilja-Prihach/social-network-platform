import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Readable } from 'node:stream';
import type { IncomingMessage } from 'node:http';
import { fetchPreviewResource, type PreviewNetwork } from '../src/modules/messaging/link-preview-fetch';

const response = (body: Buffer | string, headers: Record<string,string> = {}, status = 200) =>
  Object.assign(Readable.from([body]), { statusCode: status, headers: { 'content-type': 'text/html', ...headers } }) as IncomingMessage;

test('transport pins checked DNS, rechecks redirects and forwards no browser identity', async () => {
  const hosts: string[] = [];
  const network: PreviewNetwork = {
    resolve: async host => { hosts.push(host); return [{ address: '8.8.8.8', family: 4 }]; },
    connect: async (url, address) => {
      assert.equal(address.address, '8.8.8.8');
      return url.pathname === '/start' ? response('', { location: 'https://other.example.com/end' }, 302) : response('<title>safe</title>');
    },
  };
  const result = await fetchPreviewResource('https://example.com/start', 'html', network);
  assert.equal(result.body.toString(), '<title>safe</title>');
  assert.deepEqual(hosts, ['example.com','other.example.com']);
  network.connect = async () => response('', { location: 'http://169.254.169.254/secret' }, 302);
  await assert.rejects(fetchPreviewResource('https://example.com', 'html', network));
  network.resolve = async () => [{ address: '8.8.8.8', family: 4 }, { address: '127.0.0.1', family: 4 }];
  network.connect = async () => { assert.fail('must not connect to mixed DNS answers'); };
  await assert.rejects(fetchPreviewResource('https://example.com', 'html', network));
});

test('transport bounds actual chunks, compression, redirects and DNS deadline', async () => {
  const network: PreviewNetwork = {
    resolve: async () => [{ address: '1.1.1.1', family: 4 }],
    connect: async () => response(Buffer.alloc(512*1024+1), { 'content-length': '1' }),
  };
  await assert.rejects(fetchPreviewResource('https://example.com', 'html', network));
  network.connect = async () => response('zip', { 'content-encoding': 'gzip' });
  await assert.rejects(fetchPreviewResource('https://example.com', 'html', network));
  network.connect = async () => response('', { location: '/loop' }, 302);
  await assert.rejects(fetchPreviewResource('https://example.com', 'html', network));
  network.resolve = () => new Promise(() => {});
  const start = Date.now();
  await assert.rejects(fetchPreviewResource('https://example.com', 'html', network));
  assert.ok(Date.now() - start < 6000);
});
