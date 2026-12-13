import { createHash, timingSafeEqual } from "node:crypto"
import { get } from "@vercel/blob"

const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" }

export async function POST(request: Request) {
  const configured = process.env.KNOWLEDGE_PASSWORD_SHA256
  if (!configured || !/^[a-f\d]{64}$/.test(configured)) {
    return new Response(null, { status: 503, headers })
  }

  // The password travels in the request body and is never placed in a URL or cookie.
  if (request.headers.get("content-type") !== "application/json") {
    return new Response(null, { status: 415, headers })
  }
  const input = await request.json().catch(() => null)
  const password = input?.password
  if (typeof password !== "string" || password.length > 256 ||
      !timingSafeEqual(createHash("sha256").update(password).digest(), Buffer.from(configured, "hex"))) {
    return new Response(null, { status: 401, headers })
  }
  try {
    const graph = await get("knowledge/graph.json", { access: "private", useCache: false })
    if (!graph || graph.statusCode !== 200) return new Response(null, { status: 503, headers })
    return new Response(graph.stream, { headers: { ...headers, "Content-Type": "application/json; charset=utf-8" } })
  } catch {
    return new Response(null, { status: 503, headers })
  }
}
