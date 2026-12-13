import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertPreviewUrl, assertPublicAddress } from '../src/modules/messaging/link-preview-policy';

test('preview policy refuses internal, transition, reserved and metadata destinations', () => {
  for (const address of ['127.0.0.1','0.0.0.0','10.2.3.4','100.100.100.200','169.254.169.254','172.31.0.1','192.168.1.1','192.0.0.9','192.0.2.1','198.19.0.1','198.51.100.1','203.0.113.1','224.1.2.3','255.255.255.255','168.63.129.16','::','::1','::ffff:127.0.0.1','::ffff:8.8.8.8','fc00::1','fe80::1','ff02::1','2001::1','2001:db8::1','2002:a00:1::1','3fff::1','3ffe::1','not-ip'])
    assert.throws(() => assertPublicAddress(address), Error, address);
  for (const address of ['8.8.8.8','1.1.1.1','172.32.0.1','2001:4860:4860::8888','2606:4700:4700::1111'])
    assert.doesNotThrow(() => assertPublicAddress(address), address);
});

test('preview URL normalization cannot smuggle credentials, nonstandard ports or local literals', () => {
  for (const url of ['file:///etc/passwd','ftp://example.com','http://user:pass@example.com','http://example.com:8080','https://example.com:80','http://localhost','https://metadata.google.internal','http://127.1','http://2130706433','http://0x7f000001','http://[::ffff:127.0.0.1]','https://example.com/'+'a'.repeat(2048)])
    assert.throws(() => assertPreviewUrl(url), Error, url);
  assert.equal(assertPreviewUrl('https://Example.COM:443/path#section').href, 'https://example.com/path');
});
