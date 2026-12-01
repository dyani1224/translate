export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } });

const MAX_BYTES = 6 * 1024 * 1024;

function blockedHost(host: string) {
  const h = host.toLowerCase();
  if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || /^\[.*\]$/.test(h)) return true;
  const m = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    if (a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return true;
  }
  return false;
}

function pickCharset(contentType: string | null, head: Uint8Array) {
  const fromHeader = contentType?.match(/charset=["']?([\w-]+)/i)?.[1];
  if (fromHeader) return fromHeader;
  const ascii = new TextDecoder("latin1").decode(head);
  return ascii.match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1] ?? ascii.match(/<\?xml[^>]+encoding=["']([\w-]+)/i)?.[1] ?? "utf-8";
}

function decode(buf: Uint8Array, charset: string) {
  try {
    return new TextDecoder(charset).decode(buf);
  } catch {
    return new TextDecoder("utf-8").decode(buf);
  }
}

export async function fetchPage(request: Request) {
  let target: URL;
  try {
    target = new URL(new URL(request.url).searchParams.get("url") ?? "");
  } catch {
    return json({ error: "주소 형식이 올바르지 않아요" }, 400);
  }
  if (!/^https?:$/.test(target.protocol) || blockedHost(target.hostname)) return json({ error: "이 주소는 불러올 수 없어요" }, 400);

  const headers: Record<string, string> = {
    "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
    accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "accept-language": "ja,ko;q=0.8,en;q=0.7",
  };
  if (/syosetu\.com$/.test(target.hostname)) headers.cookie = "over18=yes";
  if (/syosetu\.org$/.test(target.hostname)) headers.cookie = "over18=off";

  try {
    const res = await fetch(target.toString(), { headers, redirect: "follow" });
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength > MAX_BYTES) return json({ error: "페이지가 너무 커요" }, 413);
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok) return json({ error: `사이트가 ${res.status} 응답을 보냈어요`, status: res.status }, 502);
    if (!/text|html|xml|json/i.test(type)) return json({ error: "글 페이지가 아니에요" }, 415);
    return json({ url: res.url || target.toString(), html: decode(buf, pickCharset(type, buf.slice(0, 4096))) });
  } catch (err) {
    console.error(err);
    return json({ error: "페이지를 불러오지 못했어요" }, 502);
  }
}

export async function googleTranslate(request: Request) {
  const q = (new URL(request.url).searchParams.get("q") ?? "").slice(0, 1500);
  if (!q.trim()) return json({ t: "", r: "" });
  try {
    const res = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=ko&dt=t&dt=rm&q=${encodeURIComponent(q)}`);
    if (!res.ok) return json({ error: "구글 번역을 불러오지 못했어요" }, 502);
    const data = (await res.json()) as unknown[][][];
    const segs = Array.isArray(data?.[0]) ? data[0] : [];
    const t = segs.map(s => (typeof s?.[0] === "string" ? s[0] : "")).join("");
    const r = segs.map(s => (typeof s?.[3] === "string" ? s[3] : "")).filter(Boolean).join(" ");
    return json({ t, r });
  } catch (err) {
    console.error(err);
    return json({ error: "구글 번역을 불러오지 못했어요" }, 502);
  }
}
