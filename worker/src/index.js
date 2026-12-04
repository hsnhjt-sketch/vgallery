const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };

function response(data, status, cors) {
  return new Response(JSON.stringify(data), { status, headers: { ...JSON_HEADERS, ...cors } });
}

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin");
  const allowed = env.ALLOWED_ORIGIN;
  if (!allowed || origin !== allowed) return {};
  return {
    "access-control-allow-origin": allowed,
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "Content-Type",
    "access-control-max-age": "86400",
    "vary": "Origin"
  };
}

async function hashIp(ip, secret) {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(ip));
  return [...new Uint8Array(signature)].map(b => b.toString(16).padStart(2, "0")).join("");
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const cors = corsHeaders(request, env);

    if (request.method === "OPTIONS") {
      if (!cors["access-control-allow-origin"]) return new Response(null, { status: 403 });
      return new Response(null, { status: 204, headers: cors });
    }

    if (!cors["access-control-allow-origin"]) {
      return response({ ok: false, error: "origin_not_allowed" }, 403, {});
    }

    if (url.pathname === "/api/results" && request.method === "GET") {
      const { results } = await env.DB.prepare(
        "SELECT work_id, COUNT(*) AS votes FROM votes GROUP BY work_id"
      ).all();
      const counts = {};
      for (const row of results || []) counts[row.work_id] = Number(row.votes);
      return response({ ok: true, votes: counts }, 200, cors);
    }

    if (url.pathname === "/api/my-votes" && request.method === "GET") {
      const browserId = String(url.searchParams.get("browserId") || "");
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(browserId)) {
        return response({ ok: false, error: "invalid_browser_id" }, 400, cors);
      }
      const { results } = await env.DB.prepare(
        "SELECT work_id FROM votes WHERE browser_id = ?"
      ).bind(browserId).all();
      return response({ ok: true, workIds: (results || []).map(row => Number(row.work_id)) }, 200, cors);
    }

    if (url.pathname === "/api/vote" && request.method === "POST") {
      const length = Number(request.headers.get("Content-Length") || 0);
      if (length > 1024) return response({ ok: false, error: "payload_too_large" }, 413, cors);

      let body;
      try { body = await request.json(); }
      catch { return response({ ok: false, error: "invalid_json" }, 400, cors); }

      const workId = Number(body?.workId);
      const browserId = String(body?.browserId || "");
      if (!Number.isInteger(workId) || workId < 1 || workId > 99) {
        return response({ ok: false, error: "invalid_work_id" }, 400, cors);
      }
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(browserId)) {
        return response({ ok: false, error: "invalid_browser_id" }, 400, cors);
      }

      const ip = request.headers.get("CF-Connecting-IP") || "unknown";
      const ipHash = await hashIp(ip, env.IP_HASH_SECRET);
      const recentFromIp = await env.DB.prepare(
        "SELECT COUNT(*) AS total FROM votes WHERE ip_hash = ? AND julianday(created_at) >= julianday('now', '-10 minutes')"
      ).bind(ipHash).first();
      if (Number(recentFromIp?.total || 0) >= 30) {
        return response({ ok: false, error: "rate_limited" }, 429, cors);
      }

      const result = await env.DB.prepare(
        "INSERT OR IGNORE INTO votes (work_id, browser_id, ip_hash) VALUES (?, ?, ?)"
      ).bind(workId, browserId, ipHash).run();

      const total = await env.DB.prepare(
        "SELECT COUNT(*) AS votes FROM votes WHERE work_id = ?"
      ).bind(workId).first();

      return response({
        ok: true,
        accepted: result.meta?.changes === 1,
        votes: Number(total?.votes || 0)
      }, 200, cors);
    }

    return response({ ok: false, error: "not_found" }, 404, cors);
  }
};
