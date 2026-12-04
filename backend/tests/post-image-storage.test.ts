import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, stat, truncate, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import sharp from 'sharp';
import { PublicHttpError } from '../src/shared/public-http-error';
import { PostImageStorage } from '../src/modules/posts/post-image-storage';
import { MAX_POST_IMAGE_BYTES } from '../src/modules/posts/post-image-validation';

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'post-images-'));
  return { root, storage: new PostImageStorage(join(root, 'storage')) };
}

function hasCode(code: string): (error: unknown) => boolean {
  return (error) =>
    error instanceof PublicHttpError &&
    (error.getResponse() as { error: { code: string } }).error.code === code;
}

test('JPEG orientation is applied, metadata removed and output survives reopening storage', async () => {
  const { root, storage } = await fixture();
  try {
    const input = join(root, 'input');
    await sharp({ create: { width: 3, height: 2, channels: 3, background: 'red' } })
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toFile(input);
    const saved = await storage.save(input);
    assert.equal(saved.mimeType, 'image/jpeg');
    assert.equal(saved.width, 2);
    assert.equal(saved.height, 3);
    const reopened = new PostImageStorage(join(root, 'storage'));
    const file = await reopened.open(saved.id);
    let output: Buffer;
    try {
      output = await file.readFile();
    } finally {
      await file.close();
    }
    assert.equal(output.length, saved.fileSize);
    const metadata = await sharp(output).metadata();
    assert.equal(metadata.exif, undefined);
    assert.equal(metadata.icc, undefined);
    assert.equal(metadata.orientation, undefined);
    assert.deepEqual(await readdir(join(root, 'storage', 'tmp')), []);
    await reopened.remove(saved.id);
    await reopened.remove(saved.id);
    assert.deepEqual(await readdir(join(root, 'storage', 'images')), []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('PNG keeps transparency and does not rely on the client filename', async () => {
  const { root, storage } = await fixture();
  try {
    const input = join(root, 'not-an-image.txt');
    await sharp({ create: { width: 2, height: 3, channels: 4, background: '#ff000080' } })
      .png()
      .toFile(input);
    const saved = await storage.save(input);
    assert.equal(saved.mimeType, 'image/png');
    const metadata = await sharp(
      await readFile(join(root, 'storage', 'images', saved.id)),
    ).metadata();
    assert.equal(metadata.hasAlpha, true);
    assert.equal(metadata.width, 2);
    assert.equal(metadata.height, 3);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('unsupported, corrupt and oversized files leave no processed files behind', async () => {
  const { root, storage } = await fixture();
  try {
    const input = join(root, 'input');
    for (const bytes of [
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
      Buffer.from([255, 216, 255, 0]),
      Buffer.alloc(0),
    ]) {
      await writeFile(input, bytes);
      await assert.rejects(storage.save(input), hasCode('INVALID_IMAGE'));
    }
    // Sparse file: exercise the byte limit without allocating 20 MiB in the test.
    await truncate(input, MAX_POST_IMAGE_BYTES + 1);
    await assert.rejects(storage.save(input), hasCode('IMAGE_TOO_LARGE'));
    assert.deepEqual(await readdir(join(root, 'storage', 'tmp')), []);
    assert.deepEqual(await readdir(join(root, 'storage', 'images')), []);
    assert.ok((await stat(input)).size > MAX_POST_IMAGE_BYTES);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('storage rejects path traversal before accessing a file', async () => {
  const { root, storage } = await fixture();
  try {
    for (const id of ['../input', '/tmp/input', 'a'.repeat(36)]) {
      assert.throws(() => storage.open(id), hasCode('INVALID_UPLOAD_ID'));
      await assert.rejects(storage.remove(id), hasCode('INVALID_UPLOAD_ID'));
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('pixel limits reject a small JPEG that declares excessive dimensions', async () => {
  const { root, storage } = await fixture();
  try {
    const bytes = await sharp({ create: { width: 2, height: 2, channels: 3, background: 'red' } })
      .jpeg()
      .toBuffer();
    const frame = bytes.indexOf(Buffer.from([255, 192]));
    assert.ok(frame >= 0);
    bytes.writeUInt16BE(8000, frame + 5);
    bytes.writeUInt16BE(8000, frame + 7);
    const input = join(root, 'input');
    await writeFile(input, bytes);
    await assert.rejects(storage.save(input), hasCode('INVALID_IMAGE'));
    assert.deepEqual(await readdir(join(root, 'storage', 'images')), []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('server rendering crops centrally, applies presets in sRGB and preserves original and alpha', async () => {
  const { root, storage } = await fixture();
  try {
    const input = join(root, 'input');
    await sharp({
      create: {
        width: 4,
        height: 2,
        channels: 4,
        background: { r: 200, g: 100, b: 50, alpha: 128 / 255 },
      },
    })
      .png()
      .toFile(input);
    const source = await storage.save(input);
    const original = await readFile(join(root, 'storage', 'images', source.id));
    for (const filterId of [
      'normal',
      'clarendon',
      'lark',
      'gingham',
      'moon',
      'valencia',
      'juno',
      'reyes',
      'ludwig',
    ]) {
      const saved = await storage.render(source.id, { aspectRatio: '1:1', zoom: 1, filterId });
      assert.equal(saved.width, 2);
      assert.equal(saved.height, 2);
      assert.notEqual(saved.id, source.id);
      const pixel = await sharp(await readFile(join(root, 'storage', 'images', saved.id)))
        .raw()
        .toBuffer();
      assert.equal(pixel[3], 128);
      if (filterId === 'normal') assert.deepEqual([...pixel.subarray(0, 3)], [200, 100, 50]);
      if (filterId === 'moon')
        for (const channel of pixel.subarray(0, 3)) assert.ok(Math.abs(channel - 116) <= 1);
    }
    assert.deepEqual(await readFile(join(root, 'storage', 'images', source.id)), original);
    const zoomed = await storage.render(source.id, {
      aspectRatio: 'original',
      zoom: 2,
      filterId: 'normal',
    });
    assert.equal(zoomed.width, 2);
    assert.equal(zoomed.height, 1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('a third simultaneous decode is rejected without queuing unbounded work', async () => {
  const { root, storage } = await fixture();
  try {
    const input = join(root, 'input');
    await sharp({ create: { width: 2, height: 2, channels: 3, background: 'red' } })
      .png()
      .toFile(input);
    const pending = [storage.save(input), storage.save(input)];
    await assert.rejects(storage.save(input), hasCode('IMAGE_PROCESSING_BUSY'));
    const saved = await Promise.all(pending);
    assert.notEqual(saved[0].id, saved[1].id);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
