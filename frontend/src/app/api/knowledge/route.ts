import { get } from "@vercel/blob"
import { API_BASE_URL } from "@/lib/http"

const headers = { "Cache-Control": "private, no-store", "Vary": "Authorization", "X-Robots-Tag": "noindex, nofollow" }

export async function GET(request: Request) {
  const authorization = request.headers.get("Authorization")
  if (!authorization || !/^Bearer \S+$/i.test(authorization)) return new Response(null, { status: 401, headers })
  const owner = process.env.KNOWLEDGE_OWNER_NICKNAME?.trim()
  if (!owner) return new Response(null, { status: 503, headers })

  try {
    const upstream = process.env.LOCAL_API_PROXY_URL || API_BASE_URL
    const session = await fetch(new URL("/api/auth/me", upstream), {
      headers: { Authorization: authorization }, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10000),
    })
    if (!session.ok) {
      const status = session.status === 401 || session.status === 403 ? session.status : 503
      return new Response(null, { status, headers })
    }
    const user = await session.json()
    if (!Number.isSafeInteger(user.id) || user.id <= 0 || user.nickname !== owner) {
      return new Response(null, { status: 403, headers })
    }

    const graph = await get("knowledge/account-graph.json", { access: "private", useCache: false })
    if (!graph || graph.statusCode !== 200) return new Response(null, { status: 503, headers })
    return new Response(graph.stream, { headers: { ...headers, "Content-Type": "application/json; charset=utf-8" } })
  } catch {
    return new Response(null, { status: 503, headers })
  }
}
