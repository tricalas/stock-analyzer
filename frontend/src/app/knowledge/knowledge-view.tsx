"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useQuery } from "@tanstack/react-query"
import { useAuth } from "@/contexts/AuthContext"
import { apiFetch } from "@/lib/http"
import { CircleDot, Crosshair, Minus, Plus, Search, X } from "lucide-react"
import { forceCenter, forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationNodeDatum } from "d3-force"
import styles from "./knowledge.module.css"

type Note = { id: string; title: string; group: string }
type Edge = { source: string; target: string }
type Graph = { nodes: Note[]; links: Edge[]; updatedAt: string }
type Point = Note & SimulationNodeDatum

const colors: Record<string, string> = { "AI 대화": "var(--chart-1)", "주제": "var(--chart-2)", "원본": "var(--chart-3)", "보관함": "var(--chart-4)" }
const color = (group: string) => colors[group] || "var(--chart-5)"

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

const initialView = { zoom: 1, x: 0, y: 0 }

function zoomView(view: typeof initialView, factor: number, anchor: { x: number; y: number } = view) {
  const zoom = Math.min(6, Math.max(0.5, view.zoom * factor))
  if (zoom === view.zoom) return view
  const ratio = zoom / view.zoom
  return {
    zoom,
    x: anchor.x + (view.x - anchor.x) * ratio,
    y: anchor.y + (view.y - anchor.y) * ratio,
  }
}

function MapView({ graph }: { graph: Graph }) {
  const [query, search] = useState("")
  const [active, select] = useState("")
  const [view, setView] = useState(initialView)
  const svgRef = useRef<SVGSVGElement>(null)
  const drag = useRef<{ x: number; y: number } | null>(null)
  const { points, byId } = useMemo(() => makeLayout(graph), [graph])
  const selected = byId.get(active)
  const adjacent = useMemo(() => new Set(graph.links.flatMap(e =>
    e.source === active ? [e.target] : e.target === active ? [e.source] : [])), [graph.links, active])
  const matches = graph.nodes.filter(n => n.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
  const matchIds = new Set(matches.map(n => n.id))
  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const onWheel = (event: WheelEvent) => {
      // A wheel event already consumed by page scrolling must not also zoom the map.
      if (!event.cancelable || !event.deltaY) return
      const screen = svg.getScreenCTM()
      if (!screen) return
      event.preventDefault()
      const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(screen.inverse())
      const box = svg.viewBox.baseVal
      const anchor = { x: point.x - box.width / 2, y: point.y - box.height / 2 }
      let delta = event.deltaY
      if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) delta *= 16
      if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) delta *= svg.clientHeight
      const factor = Math.exp(-delta * 0.002)
      setView(current => zoomView(current, factor, anchor))
    }
    svg.addEventListener("wheel", onWheel, { passive: false })
    return () => svg.removeEventListener("wheel", onWheel)
  }, [])

  function focus(note: Note) {
    select(note.id)
    if (view.zoom > 1) {
      const p = byId.get(note.id)
      if (p) setView(v => ({ ...v, x: (400 - (p.x || 0)) * v.zoom, y: (235 - (p.y || 0)) * v.zoom }))
    }
  }
  return <>
    <header className="mb-6 flex items-center justify-between gap-4">
      <div><h1 className="space-page-title">지식그래프</h1><p className="mt-1 text-sm text-muted-foreground">노트 {points.length}개 · 연결 {graph.links.length}개</p></div>
    </header>
    <div className="grid gap-6 @3xl:grid-cols-[minmax(0,1fr)_minmax(14rem,30%)]">
      <section className={styles.map} aria-label="노트 연결 지도">
        <svg ref={svgRef} viewBox="0 0 800 470" className={styles.svg} aria-label="노트를 선택해 연결 확인"
          onPointerDown={e => {
            if ((e.target as Element).closest("[data-note]")) return
            drag.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId)
          }}
          onPointerMove={e => {
            if (!drag.current) return
            const rect = e.currentTarget.getBoundingClientRect()
            const scale = Math.min(rect.width / 800, rect.height / 470)
            const dx = (e.clientX - drag.current.x) / scale, dy = (e.clientY - drag.current.y) / scale
            setView(v => ({ ...v, x: v.x + dx, y: v.y + dy })); drag.current = { x: e.clientX, y: e.clientY }
          }}
          onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}>
          <g transform={`translate(${400 + view.x} ${235 + view.y}) scale(${view.zoom}) translate(-400 -235)`}>
            {graph.links.map(e => {
              const a = byId.get(e.source), b = byId.get(e.target)
              if (!a || !b) return null
              const lit = e.source === active || e.target === active
              return <line key={e.source + e.target} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={lit ? "var(--primary)" : "var(--muted-foreground)"} opacity={lit ? 1 : selected ? 0.2 : 0.55} strokeWidth={lit ? 2 : 1.4}/>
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
        <div className="absolute right-3 bottom-3 flex rounded-lg border bg-card p-0.5 shadow-xs">
          <Button size="icon" variant="ghost" aria-label="축소" onClick={() => setView(v => zoomView(v, 1 / 1.3))}><Minus size={17}/></Button>
          <Button size="icon" variant="ghost" aria-label="지도 위치 초기화" onClick={() => setView(initialView)}><Crosshair size={17}/></Button>
          <Button size="icon" variant="ghost" aria-label="확대" onClick={() => setView(v => zoomView(v, 1.3))}><Plus size={17}/></Button>
        </div>
      </section>
      <aside className="min-w-0">
        {selected ? <>
          <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground"><span>{selected.group}</span><Button size="icon" variant="ghost" aria-label="노트 목록으로" onClick={() => select("")}><X size={17}/></Button></div>
          <h2 className="text-lg leading-snug font-semibold break-words">{selected.title}</h2>
          <h3 className="mt-5 mb-2 text-sm font-medium">연결된 노트 · {adjacent.size}</h3>
          {!adjacent.size && <p className="text-sm text-muted-foreground">이 노트에 연결된 문서가 아직 없어요.</p>}
          {Array.from(adjacent).map(id => byId.get(id)).filter(n => n !== undefined).map(n =>
            <button className={styles.row} key={n.id} onClick={() => focus(n)}><CircleDot size={15} color={color(n.group)}/>{n.title}</button>)}
        </> : <>
          <h2 className="font-semibold">노트 목록</h2>
          <label className="relative my-3 block"><Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"/><Input className="pl-9" aria-label="노트 제목 검색" placeholder="제목 검색" value={query} onChange={e => search(e.target.value)}/></label>
          <div className="max-h-64 overflow-y-auto @3xl:max-h-[48vh]">{matches.map(n => <button className={styles.row} key={n.id} onClick={() => focus(n)}>
            <CircleDot size={15} color={color(n.group)}/><span>{n.title}</span></button>)}</div>
          {!matches.length && <p className="text-sm text-muted-foreground">{graph.nodes.length ? "검색 결과가 없어요." : "보관함에 노트를 추가해 주세요."}</p>}
        </>}
      </aside>
    </div>
    <p className="mt-3 text-xs text-muted-foreground">마지막 동기화 · {new Date(graph.updatedAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })} KST</p>
  </>
}

export default function KnowledgeView() {
  const { user } = useAuth()
  const graph = useQuery({
    queryKey: ["knowledge-graph", user?.id],
    enabled: !!user,
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const response = await apiFetch("/api/knowledge", { cache: "no-store", signal })
      if (response.status === 403) throw new Error("이 계정에는 개인 지식그래프를 볼 권한이 없어요.")
      if (!response.ok) throw new Error("그래프를 불러올 수 없어요. 잠시 후 다시 시도해 주세요.")
      return await response.json() as Graph
    },
  })

  if (graph.data && !graph.isError) return <MapView graph={graph.data} />
  return <>
    <h1 className="space-page-title mb-6">지식그래프</h1>
    <div className="text-sm text-muted-foreground">
      {graph.isError
        ? <p role="alert">{graph.error.message}</p>
        : <p role="status">그래프를 불러오는 중…</p>}
    </div>
  </>
}
