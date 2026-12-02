/**
 * Session map from a stored media URI to an object URL.
 *
 * Only the web build uses it: exported creations live in IndexedDB, and the Library needs a
 * playable URL for them. On Android the map stays empty and `MediaEngine.url()` handles
 * content URIs, so nothing here can leak a browser concept into the native path.
 */
const urls = new Map<string, string>();

export function registerBlobUrl(uri: string, url: string): void {
  const previous = urls.get(uri);
  if (previous && previous !== url) URL.revokeObjectURL(previous);
  urls.set(uri, url);
}

export function blobUrlFor(uri: string | null | undefined): string | undefined {
  if (!uri) return undefined;
  return urls.get(uri);
}

export function forgetBlobUrl(uri: string): void {
  const url = urls.get(uri);
  if (url) URL.revokeObjectURL(url);
  urls.delete(uri);
}
