import test from "node:test"
import assert from "node:assert/strict"
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { buildGraph } from "../scripts/sync-knowledge.mjs"

test("graph contains titles and resolved note links without note bodies or private configuration", async t => {
  const root = await mkdtemp(path.join(tmpdir(), "knowledge-"))
  t.after(() => rm(root, { recursive: true, force: true }))
  for (const dir of [".obsidian", "원본", "주제"]) await mkdir(path.join(root, dir))
  await writeFile(path.join(root, ".obsidian", "hidden.md"), "# hidden")
  await writeFile(path.join(root, "원본", "대화.md"), "# 첫 대화\n이 본문은 공개하지 않는다.")
  await writeFile(path.join(root, "주제", "정리.md"), "# 정리\n[[원본/대화#질문|근거]]\n[같은 근거](../원본/대화.md)")
  await writeFile(path.join(root, "시작.md"), "# 시작\n[[정리]]\n`[[대화]]`")
  const graph = await buildGraph(root)
  assert.equal(graph.nodes.length, 3)
  assert.equal(graph.links.length, 2)
  assert.doesNotMatch(JSON.stringify(graph), /본문|hidden|근거/)
  for (const note of graph.nodes) assert.deepEqual(Object.keys(note).sort(), ["group", "id", "title"])
  assert.deepEqual(await buildGraph(root), graph)
})
