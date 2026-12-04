import { describe, expect, it } from 'vitest';
import { jsonBody } from './compress';

async function unpack(buf: ArrayBuffer): Promise<string> {
  const stream = new Response(buf).body!.pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}

describe('request bodies', () => {
  it('sends a small body as plain JSON', async () => {
    const out = await jsonBody({ a: 1 });
    expect(out.data).toBe('{"a":1}');
    expect(out.headers['Content-Encoding']).toBeUndefined();
  });

  it('packs a large body, and it unpacks to the same JSON', async () => {
    const body = {
      points: Array.from({ length: 3000 }, (_, i) => ({
        i,
        COP: i / 7,
        name: 'Butane_1 – Wasser ü',
      })),
    };
    const out = await jsonBody(body);
    expect(out.headers['Content-Encoding']).toBe('gzip');
    expect(out.data).toBeInstanceOf(ArrayBuffer);
    const text = await unpack(out.data as ArrayBuffer);
    expect(text).toBe(JSON.stringify(body));
    expect((out.data as ArrayBuffer).byteLength).toBeLessThan(text.length / 3);
  });
});

describe('without CompressionStream (old browsers)', () => {
  it('sends plain JSON', async () => {
    const saved = globalThis.CompressionStream;
    // @ts-expect-error: simulate a browser without it
    delete globalThis.CompressionStream;
    try {
      const body = { points: Array.from({ length: 3000 }, (_, i) => ({ i })) };
      const out = await jsonBody(body);
      expect(out.data).toBe(JSON.stringify(body));
      expect(out.headers['Content-Encoding']).toBeUndefined();
    } finally {
      globalThis.CompressionStream = saved;
    }
  });
});
