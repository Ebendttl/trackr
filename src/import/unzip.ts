import { FileError, LARGEST_FILE } from './read';

const isGzip = (bytes: Uint8Array) => bytes[0] === 0x1f && bytes[1] === 0x8b;

/**
 * Opens files that were gzipped, as bulk exports often are. A tiny file can hide
 * a huge one, so it counts as it goes and stops at the same limit as any file.
 */
export async function unzip(name: string, bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  if (!isGzip(bytes)) return bytes;
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > LARGEST_FILE) break;
      parts.push(value);
    }
  } catch {
    throw new FileError(`${name} is damaged and can't be opened.`);
  }
  if (size > LARGEST_FILE) {
    void reader.cancel();
    throw new FileError(`${name} is too large once opened. The limit is 40 MB.`);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
