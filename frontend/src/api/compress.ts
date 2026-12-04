/** Large request bodies sent gzip-compressed. Browsers do not compress what
 *  they send, and the economic analysis sends every heat pump the
 *  optimization found (several hundred kB of JSON); packed it is about a
 *  tenth. The backend unpacks it before any route reads it
 *  (backend/app/gzip_request.py). Small bodies, and browsers without
 *  CompressionStream, send plain JSON as before. */

const MIN_BYTES = 32 * 1024;

export async function jsonBody(
  body: unknown
): Promise<{ data: string | ArrayBuffer; headers: Record<string, string> }> {
  const json = JSON.stringify(body);
  if (json.length < MIN_BYTES || typeof CompressionStream === 'undefined')
    return { data: json, headers: { 'Content-Type': 'application/json' } };
  try {
    const stream = new Response(json).body!.pipeThrough(new CompressionStream('gzip'));
    const data = await new Response(stream).arrayBuffer();
    return {
      data,
      headers: { 'Content-Type': 'application/json', 'Content-Encoding': 'gzip' },
    };
  } catch {
    return { data: json, headers: { 'Content-Type': 'application/json' } };
  }
}
