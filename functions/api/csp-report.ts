// Legacy CSP report format, sent by browsers using report-uri.
export async function onRequestPost({ request }: { request: Request }) {
  const reply = (status: number) =>
    new Response(null, { status, headers: { "Cache-Control": "no-store" } });
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/csp-report")
    return reply(415);

  const reader = request.body?.getReader();
  if (!reader) return reply(400);
  const buffer = new Uint8Array(16384);
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (size + value.length > buffer.length) {
        await reader.cancel();
        return reply(413);
      }
      buffer.set(value, size);
      size += value.length;
    }
    const report = JSON.parse(new TextDecoder().decode(buffer.subarray(0, size)))?.["csp-report"];
    const directive = report?.["effective-directive"] ?? report?.["violated-directive"];
    const blocked = report?.["blocked-uri"];
    const page = new URL(report?.["document-uri"]);
    if (page.origin !== new URL(request.url).origin ||
        typeof directive !== "string" || !/^[a-z-]{1,50}$/.test(directive) ||
        typeof blocked !== "string") return reply(400);

    // Never log paths, query parameters, script samples or the raw report.
    const source = /^https?:\/\//i.test(blocked) ? new URL(blocked).origin :
      ["inline", "eval", "data", "blob", "wasm-eval"].includes(blocked) ? blocked : "other";
    console.info(JSON.stringify({ event: "csp-report", directive, source: source.slice(0, 256) }));
    return reply(204);
  } catch {
    return reply(400);
  }
}
