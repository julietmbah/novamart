/** Read only a bounded number of bytes. Reject oversized/chunked requests
 * before parsing, rather than buffering an unlimited body in request.text().
 * No provider calls or request contents are logged here. */
export class RequestBodyLimitError extends Error {}

export async function readBoundedText(request: Request, limit: number): Promise<string> {
  const declared = request.headers.get("content-length");
  if (!Number.isSafeInteger(limit) || limit < 1) throw new Error("Invalid body limit");
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > limit)) {
    void request.body?.cancel().catch(() => {});
    throw new RequestBodyLimitError("Request too large or invalid length");
  }
  if (!request.body) throw new Error("Missing request body");
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) throw new RequestBodyLimitError("Request too large");
      text += decoder.decode(value, {stream: true});
    }
    return text + decoder.decode();
  } catch (error) {
    void reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
}
