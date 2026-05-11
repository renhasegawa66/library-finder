export default async (req) => {
  const url = new URL(req.url);
  const lat = url.searchParams.get("lat");
  const lng = url.searchParams.get("lng");
  const limitRaw = url.searchParams.get("limit") || "10";
  const limit = Math.min(Math.max(parseInt(limitRaw, 10) || 10, 1), 50);

  const isNum = (v) => Number.isFinite(parseFloat(v));
  if (!isNum(lat) || !isNum(lng)) {
    return json({ error: "lat and lng query params required" }, 400);
  }

  const apiKey = process.env.CALIL_API_KEY;
  if (!apiKey) {
    return json({ error: "CALIL_API_KEY is not configured" }, 500);
  }

  const calilUrl =
    "https://api.calil.jp/library" +
    `?appkey=${encodeURIComponent(apiKey)}` +
    `&geocode=${encodeURIComponent(`${lng},${lat}`)}` +
    `&limit=${limit}` +
    `&format=json` +
    `&callback=no`;

  try {
    const res = await fetch(calilUrl);
    if (!res.ok) {
      return json({ error: `Calil API responded ${res.status}` }, 502);
    }
    const text = await res.text();
    const data = parseCalilBody(text);
    return json(data, 200, {
      "Cache-Control": "public, max-age=3600, s-maxage=3600",
    });
  } catch (err) {
    return json({ error: err.message || "upstream fetch failed" }, 502);
  }
};

function parseCalilBody(text) {
  try {
    return JSON.parse(text);
  } catch {
    const m = text.match(/^[^([]*\((.*)\);?\s*$/s);
    if (m) return JSON.parse(m[1]);
    throw new Error("Invalid response body from Calil");
  }
}

function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      ...extraHeaders,
    },
  });
}

export const config = { path: "/api/library" };
