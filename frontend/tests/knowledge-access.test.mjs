import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { runInNewContext } from "node:vm"
import test from "node:test"
import ts from "typescript"

const source = readFileSync(new URL("../src/app/api/knowledge/route.ts", import.meta.url), "utf8")
const { outputText } = ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
} })

test("only the configured account verified by the investment API can read the private graph", async () => {
  for (const [token, user, expected] of [
    [null, null, 401], ["expired", null, 401], ["guest", { id: 7, nickname: "other" }, 403],
    ["temporary-admin", { id: 0, nickname: "owner" }, 403], ["valid", { id: 4, nickname: "owner" }, 200],
  ]) {
    const exports = {}
    let reads = 0
    runInNewContext(outputText, {
      exports, Response, URL, AbortSignal, process: { env: { KNOWLEDGE_OWNER_NICKNAME: "owner" } },
      require: name => name === "@vercel/blob" ? { get: async () => {
        reads++
        return { statusCode: 200, stream: "graph" }
      } } : { API_BASE_URL: "https://investment.example" },
      fetch: async (url, options) => {
        assert.equal(url.href, "https://investment.example/api/auth/me")
        assert.equal(options.headers.Authorization, "Bearer " + token)
        return user ? Response.json(user) : new Response(null, { status: 401 })
      },
    })
    const result = await exports.GET(new Request("https://example.test/api/knowledge", {
      headers: token ? { Authorization: "Bearer " + token } : {},
    }))
    assert.equal(result.status, expected)
    assert.equal(reads, expected === 200 ? 1 : 0)
    assert.match(result.headers.get("cache-control"), /no-store/)
  }
})
