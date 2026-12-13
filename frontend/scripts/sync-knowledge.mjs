import { createHash } from "node:crypto"
import { readdir, readFile, rename, writeFile } from "node:fs/promises"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { put } from "@vercel/blob"

async function markdownFiles(root, folder = "") {
  const result = []
  const entries = await readdir(path.join(root, folder), { withFileTypes: true })
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue
    const name = path.join(folder, entry.name)
    if (entry.isDirectory()) result.push(...await markdownFiles(root, name))
    else if (entry.isFile() && /\.md$/i.test(name)) result.push(name)
  }
  return result.sort()
}

const normalize = value => value.normalize("NFC").replace(/\.md$/i, "")
const hash = value => createHash("sha256").update(value).digest("hex")

export async function buildGraph(root) {
  const notes = []
  for (const filename of await markdownFiles(root)) {
    const key = normalize(filename)
    const text = await readFile(path.join(root, filename), "utf8")
    const prose = text.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, "")
      .replace(/^`{3,}[^\n]*\n[\s\S]*?^`{3,}[^\n]*$/gm, "").replace(/`[^`\n]*`/g, "")
    const title = (/^#\s+(.+)$/m.exec(prose)?.[1] || path.basename(key)).trim()
    const parts = key.split("/")
    const group = parts.includes("AI 대화") ? "AI 대화" : parts.length > 1 ? parts[0] : "보관함"
    notes.push({ key, id: hash(key).slice(0, 28), title, group, prose })
  }
  const byPath = new Map(notes.map(note => [note.key, note.id]))
  const byName = new Map()
  for (const note of notes) {
    const name = path.basename(note.key)
    byName.set(name, byName.has(name) ? null : note.id)
  }
  const links = []
  const seen = new Set()
  for (const note of notes) {
    const targets = [
      ...Array.from(note.prose.matchAll(/\[\[([^\]|#\n]+)(?:[^\]\n]*)\]\]/g), m => [m[1], true]),
      ...Array.from(note.prose.matchAll(/\[[^\]\n]*\]\((?:<([^>\n]+)>|([^()\s]+))\)/g), m => [m[1] || m[2], false]),
    ]
    for (const [raw, wiki] of targets) {
      if (/^[a-z][a-z\d+.-]*:|^\/\//i.test(raw)) continue
      let value
      try { value = normalize(decodeURIComponent(raw.split("#")[0].trim())) } catch { continue }
      if (!value) continue
      const relative = path.normalize(path.join(path.dirname(note.key), value))
      const target = wiki
        ? byPath.get(value) || byPath.get(relative) || byName.get(value)
        : byPath.get(relative) || byPath.get(value.replace(/^\//, ""))
      if (!target || target === note.id) continue
      const edge = [note.id, target].sort().join("/")
      if (seen.has(edge)) continue
      seen.add(edge)
      links.push({ source: note.id, target })
    }
  }
  return { nodes: notes.map(({ id, title, group }) => ({ id, title, group })), links }
}

async function sync() {
  const [root, checkpoint] = process.argv.slice(2)
  if (!root || !checkpoint) throw new Error("Expected vault and checkpoint paths")
  const graph = await buildGraph(root)
  const pathname = "knowledge/account-graph.json"
  const digest = hash(pathname + JSON.stringify(graph))
  const previous = await readFile(checkpoint, "utf8").catch(error => {
    if (error.code === "ENOENT") return ""
    throw error
  })
  if (digest === previous) return
  await put(pathname, JSON.stringify({ ...graph, updatedAt: new Date().toISOString() }), {
    access: "private", addRandomSuffix: false, allowOverwrite: true, contentType: "application/json", cacheControlMaxAge: 60,
  })
  const temp = checkpoint + "." + process.pid
  await writeFile(temp, digest, { mode: 0o600 })
  await rename(temp, checkpoint)
  console.log(`Synced ${graph.nodes.length} notes and ${graph.links.length} links.`)
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  sync().catch(error => { console.error("Knowledge sync failed:", error.name); process.exitCode = 1 })
}
