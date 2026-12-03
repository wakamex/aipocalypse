// Enforce the decoded streaming size too: Content-Length may be absent or compressed.
export const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
export async function boundedJSON(response) {
  const reader = response.body.getReader();
  let size = 0;
  const chunks = [];
  try {
    if (Number(response.headers.get('content-length')) > MAX_RESPONSE_BYTES) throw Error('Response too large');
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_RESPONSE_BYTES) throw Error('Response too large');
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return JSON.parse(new TextDecoder().decode(bytes));
  } finally { await reader.cancel(); reader.releaseLock(); }
}
