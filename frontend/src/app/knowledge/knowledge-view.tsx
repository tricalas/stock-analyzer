"use client"

import { useMemo, useRef, useState, type FormEvent } from "react"
import Link from "next/link"
import { ArrowLeft, ArrowRight, CircleDot, Crosshair, LockKeyhole, Minus, Network, Plus, Search, X } from "lucide-react"
import { forceCenter, forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationNodeDatum } from "d3-force"
import styles from "./knowledge.module.css"

type Note = { id: string; title: string; group: string }
type Edge = { source: string; target: string }
type Graph = { nodes: Note[]; links: Edge[]; updatedAt: string }
type Point = Note & SimulationNodeDatum

const colors: Record<string, string> = { "AI 대화": "#9aa8fb", "주제": "#63d4b8", "원본": "#eeb47e", "보관함": "#e8c76b" }
const color = (group: string) => colors[group] || "#c0b1d6"

function makeLayout(graph: Graph) {
  const points: Point[] = graph.nodes.map(node => ({ ...node }))
  const edges = graph.links.map(edge => ({ ...edge }))
  const simulation = forceSimulation(points)
    .force("edges", forceLink<Point, Edge>(edges).id(p => p.id).distance(105))
    .force("repel", forceManyBody().strength(-250))
    .force("collision", forceCollide(28))
    .force("center", forceCenter(0, 0)).force("x", forceX(0).strength(0.07)).force("y", forceY(0).strength(0.07))
    .stop()
  simulation.tick(points.length > 800 ? 75 : 150)
  const radiusX = points.reduce((max, p) => Math.max(max, Math.abs(p.x || 0)), 20)
  const radiusY = points.reduce((max, p) => Math.max(max, Math.abs(p.y || 0)), 20)
  const unit = Math.min(1.9, 322 / radiusX, 176 / radiusY)
  for (const point of points) {
    point.x = 400 + (point.x || 0) * unit
    point.y = 235 + (point.y || 0) * unit
  }
  return { points, byId: new Map(points.map(p => [p.id, p])) }
}

function MapView({ graph, lock }: { graph: Graph; lock: () => void }) {
  const [query, search] = useState("")
  const [active, select] = useState("")
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const drag = useRef<{ x: number; y: number } | null>(null)
  const { points, byId } = useMemo(() => makeLayout(graph), [graph])
  const selected = byId.get(active)
  const adjacent = useMemo(() => new Set(graph.links.flatMap(e =>
    e.source === active ? [e.target] : e.target === active ? [e.source] : [])), [graph.links, active])
  const matches = graph.nodes.filter(n => n.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
  const matchIds = new Set(matches.map(n => n.id))
  function focus(note: Note) {
    select(note.id)
    if (zoom > 1) {
      const p = byId.get(note.id)
      if (p) setPan({ x: (400 - (p.x || 0)) * zoom, y: (235 - (p.y || 0)) * zoom })
    }
  }
  return <>
    <div className={styles.heading}>
      <div><h1>지식그래프</h1><p>노트 {points.length}개 · 연결 {graph.links.length}개</p></div>
      <button className={styles.outline} onClick={lock}><LockKeyhole size={15}/>잠그기</button>
    </div>
    <div className={styles.workspace}>
      <section className={styles.map} aria-label="노트 연결 지도">
        <svg viewBox="0 0 800 470" className={styles.svg} aria-label="노트를 선택해 연결 확인"
          onPointerDown={e => {
            if ((e.target as Element).closest("[data-note]")) return
            drag.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId)
          }}
          onPointerMove={e => {
            if (!drag.current) return
            const rect = e.currentTarget.getBoundingClientRect()
            const scale = Math.min(rect.width / 800, rect.height / 470)
            const dx = (e.clientX - drag.current.x) / scale, dy = (e.clientY - drag.current.y) / scale
            setPan(v => ({ x: v.x + dx, y: v.y + dy })); drag.current = { x: e.clientX, y: e.clientY }
          }}
          onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}>
          <g transform={`translate(${400 + pan.x} ${235 + pan.y}) scale(${zoom}) translate(-400 -235)`}>
            {graph.links.map(e => {
              const a = byId.get(e.source), b = byId.get(e.target)
              if (!a || !b) return null
              const lit = e.source === active || e.target === active
              return <line key={e.source + e.target} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={lit ? "#86dbc2" : "#465855"} opacity={!selected || lit ? 1 : 0.35} strokeWidth={lit ? 2 : 1.4}/>
            })}
            {points.map(n => {
              const isActive = n.id === active
              const bright = matchIds.has(n.id) && (!selected || isActive || adjacent.has(n.id))
              return <g data-note={n.id} key={n.id} transform={`translate(${n.x} ${n.y})`} opacity={bright ? 1 : 0.32}
                role="button" tabIndex={0} aria-label={n.title} onClick={() => focus(n)}
                onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); focus(n) } }}>
                <title>{n.title}</title><circle r={15} fill="transparent"/>
                {isActive && <circle r={12} fill="none" stroke={color(n.group)}/>}
                <circle r={isActive ? 7 : 5.5} fill={color(n.group)}/>
                {(points.length <= 24 || isActive || adjacent.has(n.id) || (query && matchIds.has(n.id))) &&
                  <text y="23" textAnchor="middle">{n.title.length > 16 ? n.title.slice(0, 15) + "…" : n.title}</text>}
              </g>
            })}
          </g>
        </svg>
        <div className={styles.legend}>{Array.from(new Set(graph.nodes.map(n => n.group))).map(g =>
          <span key={g}><i style={{ background: color(g) }}/>{g}</span>)}</div>
        <div className={styles.tools}>
          <button aria-label="축소" onClick={() => setZoom(z => Math.max(0.5, z / 1.3))}><Minus size={17}/></button>
          <button aria-label="지도 위치 초기화" onClick={() => { setPan({ x: 0, y: 0 }); setZoom(1) }}><Crosshair size={17}/></button>
          <button aria-label="확대" onClick={() => setZoom(z => Math.min(6, z * 1.3))}><Plus size={17}/></button>
        </div>
      </section>
      <aside className={styles.side}>
        {selected ? <>
          <div className={styles.sideTop}><span>{selected.group}</span><button aria-label="노트 목록으로" onClick={() => select("")}><X size={17}/></button></div>
          <h2>{selected.title}</h2>
          <h3>연결된 노트 · {adjacent.size}</h3>
          {!adjacent.size && <p>이 노트에 연결된 문서가 아직 없어요.</p>}
          {Array.from(adjacent).map(id => byId.get(id)).filter(n => n !== undefined).map(n =>
            <button className={styles.row} key={n.id} onClick={() => focus(n)}><CircleDot size={15} color={color(n.group)}/>{n.title}</button>)}
        </> : <>
          <h2>노트 목록</h2>
          <label className={styles.search}><Search size={16}/><input aria-label="노트 제목 검색" placeholder="제목 검색" value={query} onChange={e => search(e.target.value)}/></label>
          <div className={styles.list}>{matches.map(n => <button className={styles.row} key={n.id} onClick={() => focus(n)}>
            <CircleDot size={15} color={color(n.group)}/><span>{n.title}</span></button>)}</div>
          {!matches.length && <p>{graph.nodes.length ? "검색 결과가 없어요." : "보관함에 노트를 추가해 주세요."}</p>}
        </>}
      </aside>
    </div>
    <p className={styles.updated}>마지막 동기화 · {new Date(graph.updatedAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })} KST</p>
  </>
}

export default function KnowledgeView() {
  const [graph, setGraph] = useState<Graph | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  async function unlock(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const password = new FormData(form).get("password")
    setBusy(true); setError("")
    try {
      const res = await fetch("/api/knowledge", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }), cache: "no-store" })
      if (res.status === 401) { setError("비밀번호를 확인해 주세요."); return }
      if (!res.ok) throw new Error()
      const data: Graph = await res.json()
      form.reset(); setGraph(data)
    } catch { setError("그래프를 불러올 수 없어요. 잠시 후 다시 시도해 주세요.") }
    finally { setBusy(false) }
  }
  return <main className={styles.shell}>
    <nav className={styles.nav}><Link href="/"><ArrowLeft size={15}/>Tricalas Space</Link><Network size={22}/></nav>
    <div className={styles.inner}>{graph ? <MapView graph={graph} lock={() => setGraph(null)}/> :
      <div className={styles.gate}><div className={styles.gateIcon}><Network size={33}/></div>
        <h1>내 지식그래프</h1><p>비밀번호를 입력해 보관함의 노트와 연결을 살펴보세요.</p>
        <form onSubmit={unlock}><label htmlFor="vault-password">비밀번호</label>
          <input id="vault-password" name="password" type="password" autoComplete="current-password" required maxLength={256}/>
          {error && <p className={styles.error} role="alert">{error}</p>}
          <button type="submit" disabled={busy}>{busy ? "불러오는 중…" : "그래프 열기"}<ArrowRight size={17}/></button>
        </form>
      </div>}</div>
  </main>
}
