"use client"

import { useEffect, useRef } from "react"
import styles from "./space-banner.module.css"

const turn = Math.PI * 2
const orbits = [
  { radius: 75, size: 7, phase: 2.8, period: 17, spinPeriod: 6, colors: ["#b65735", "#ffd79f"], bands: 4 },
  { radius: 128, size: 14, phase: 4, period: 27, spinPeriod: 9, colors: ["#267687", "#c1f3df"], bands: 9 },
  { radius: 184, size: 18, phase: .42, period: 39, spinPeriod: 7, colors: ["#be805a", "#ffe2ad"], bands: 14 },
  { radius: 238, size: 10, phase: 3.03, period: 55, spinPeriod: 12, colors: ["#665f9a", "#e0d3ef"], bands: 7 },
]

function solarTexture() {
  const surface = document.createElement("canvas")
  surface.width = surface.height = 192
  const ctx = surface.getContext("2d")!
  ctx.translate(96, 96)
  ctx.beginPath()
  ctx.arc(0, 0, 95, 0, turn)
  ctx.clip()
  const light = ctx.createRadialGradient(-24, -30, 2, 0, 0, 98)
  light.addColorStop(0, "#fffbd3")
  light.addColorStop(.53, "#ffe080")
  light.addColorStop(.85, "#ffb444")
  light.addColorStop(1, "#ee731e")
  ctx.fillStyle = light
  ctx.fillRect(-96, -96, 192, 192)

  // Fine curls follow the solar surface. The seeded texture stays stable between frames.
  let seed = 173
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
  for (let i = 0; i < 1400; i++) {
    const x = random() * 192 - 96, y = random() * 192 - 96
    const angle = 1.8 * Math.sin(x / 26) + Math.cos(y / 17)
    ctx.strokeStyle = i % 3 ? "rgba(255,255,201,.28)" : "rgba(213,90,20,.19)"
    ctx.lineWidth = .7 + random() * 1.4
    ctx.beginPath()
    ctx.ellipse(x, y, 2 + random() * 5, 1 + random() * 2, angle, 0, 2.8)
    ctx.stroke()
  }
  return surface
}

function drawSun(ctx: CanvasRenderingContext2D, texture: HTMLCanvasElement, time: number) {
  const pulse = 1 + .045 * Math.sin(time * .8)
  const radius = 94 * pulse
  const glow = ctx.createRadialGradient(0, 0, 29, 0, 0, radius)
  glow.addColorStop(0, "rgba(255,208,99,.95)")
  glow.addColorStop(.13, "rgba(255,180,68,.58)")
  glow.addColorStop(.42, "rgba(255,155,58,.21)")
  glow.addColorStop(1, "rgba(255,149,69,0)")
  ctx.fillStyle = glow
  ctx.fillRect(-radius, -radius, radius * 2, radius * 2)
  ctx.save()
  ctx.rotate(time * .022)
  for (let i = 0; i < 11; i++) {
    ctx.rotate(turn / 11)
    const reach = 35 + 4 * Math.sin(i * 5 + time * .45)
    ctx.strokeStyle = "rgba(255,175,62,.58)"
    ctx.lineWidth = .9
    ctx.beginPath()
    ctx.moveTo(31, -6)
    ctx.bezierCurveTo(reach + 5, -12, reach, 5, 31, 8)
    ctx.stroke()
  }
  ctx.drawImage(texture, -32, -32, 64, 64)
  ctx.restore()
}

function drawPlanet(ctx: CanvasRenderingContext2D, orbit: typeof orbits[number], x: number, y: number, depth: number, ringed: boolean, time: number) {
  ctx.save()
  ctx.translate(x, y)
  const radius = orbit.size * (1 + depth * .11)
  ctx.scale(radius, radius)
  function ring(start: number, end: number) {
    for (const [radius, width, color] of [[1.55, .25, "#b79a827d"], [1.78, .09, "#e7c294"], [1.91, .035, "#9f826e"]] as const) {
      ctx.beginPath()
      ctx.ellipse(0, 0, radius, radius * .26, -.35, start, end)
      ctx.strokeStyle = color
      ctx.lineWidth = width
      ctx.stroke()
    }
  }
  if (ringed) ring(Math.PI, turn)
  ctx.save()
  ctx.beginPath()
  ctx.arc(0, 0, 1, 0, turn)
  ctx.clip()
  ctx.fillStyle = orbit.colors[0]
  ctx.fillRect(-1, -1, 2, 2)
  ctx.save()
  ctx.rotate(-.24)
  const spin = orbit.phase + turn * time / orbit.spinPeriod
  ctx.strokeStyle = orbit.colors[1]
  for (let i = 0; i < orbit.bands; i++) {
    const latitude = Math.PI * ((i + .5) / orbit.bands - .5)
    ctx.globalAlpha = .32 + .26 * Math.sin(i * 2.4) ** 2
    ctx.lineWidth = .04 + .08 * Math.cos(i * 1.8) ** 2
    ctx.beginPath()
    for (let j = 0; j <= 24; j++) {
      const longitude = Math.PI * (j / 24 - .5)
      const surfaceLongitude = longitude - spin
      const band = latitude + .075 * Math.sin(2 * surfaceLongitude + i) + .04 * Math.sin(3 * surfaceLongitude - i)
      const px = Math.cos(band) * Math.sin(longitude)
      const py = Math.sin(band)
      if (j === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.stroke()
  }
  // Oval storms narrow at the limb and disappear on the far hemisphere.
  for (let i = 0; i < 3; i++) {
    const longitude = spin + turn * i / 3
    const facing = Math.cos(longitude)
    if (facing <= 0) continue
    const latitude = (i - 1) * .38
    const px = Math.cos(latitude) * Math.sin(longitude)
    const py = Math.sin(latitude)
    ctx.globalAlpha = .85 * Math.min(1, facing * 4)
    ctx.fillStyle = orbit.colors[1]
    ctx.beginPath()
    ctx.ellipse(px, py, .23 * facing, .1, 0, 0, turn)
    ctx.fill()
    ctx.fillStyle = orbit.colors[0]
    ctx.beginPath()
    ctx.ellipse(px, py, .13 * facing, .052, 0, 0, turn)
    ctx.fill()
  }
  ctx.restore()
  const direction = Math.atan2(-y, -x)
  const lx = Math.cos(direction) * .65, ly = Math.sin(direction) * .65
  const shade = ctx.createRadialGradient(lx, ly, .04, lx * .58, ly * .58, 1.48)
  shade.addColorStop(0, "rgba(255,244,208,.78)")
  shade.addColorStop(.34, "rgba(255,222,166,.32)")
  shade.addColorStop(.57, "rgba(41,30,51,.08)")
  shade.addColorStop(.85, "rgba(30,23,47,.72)")
  shade.addColorStop(1, "rgba(24,20,43,.92)")
  ctx.fillStyle = shade
  ctx.fillRect(-1, -1, 2, 2)
  ctx.restore()
  if (ringed) ring(0, Math.PI)
  ctx.restore()
}

function paint(ctx: CanvasRenderingContext2D, sun: HTMLCanvasElement, time: number, dark: boolean) {
  const planets = orbits.map((orbit, index) => {
    const angle = orbit.phase + turn * time / orbit.period
    const tilt = -.26 + .09 * Math.sin(time * .085 + index * .6)
    const minor = orbit.radius * (.31 + .05 * Math.sin(time * .075 + index))
    ctx.save()
    ctx.rotate(tilt)
    ctx.lineWidth = .95
    ctx.strokeStyle = dark ? "#d8bdbb52" : "#96625457"
    ctx.beginPath()
    ctx.ellipse(0, 0, orbit.radius, minor, 0, 0, turn)
    ctx.stroke()
    // A short brighter arc travels with its planet along the changing orbital plane.
    ctx.beginPath()
    ctx.ellipse(0, 0, orbit.radius, minor, 0, angle - .72, angle)
    ctx.strokeStyle = dark ? "#f9d7a89c" : "#a87551a8"
    ctx.stroke()
    ctx.restore()
    const u = orbit.radius * Math.cos(angle), v = minor * Math.sin(angle)
    return { orbit, x: u * Math.cos(tilt) - v * Math.sin(tilt), y: u * Math.sin(tilt) + v * Math.cos(tilt), depth: Math.sin(angle), ringed: index === 2 }
  }).sort((a, b) => a.depth - b.depth)

  const renderPlanet = (p: typeof planets[number]) => drawPlanet(ctx, p.orbit, p.x, p.y, p.depth, p.ringed, time)
  planets.filter(p => p.depth < 0).forEach(renderPlanet)
  drawSun(ctx, sun, time)
  planets.filter(p => p.depth >= 0).forEach(renderPlanet)
}

export function SolarSystem({ paused }: { paused: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const elapsed = useRef(0)
  const texture = useRef<HTMLCanvasElement | null>(null)
  useEffect(() => {
    const el = canvas.current
    const ctx = el?.getContext("2d")
    if (!el || !ctx) return
    const sun = texture.current ??= solarTexture()
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)")
    let visible = true
    let frame = 0, lastFrame = 0
    const draw = () => {
      const w = el.width, h = el.height
      const scale = Math.min(w / 530, h / 222)
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, w, h)
      ctx.setTransform(scale, 0, 0, scale, w / 2, h / 2)
      paint(ctx, sun, elapsed.current, document.documentElement.classList.contains("dark"))
    }
    const tick = (now: number) => {
      if (!lastFrame || now - lastFrame >= 1000 / 32) {
        if (lastFrame) elapsed.current += Math.min(now - lastFrame, 100) / 1000
        lastFrame = now
        draw()
      }
      frame = requestAnimationFrame(tick)
    }
    const refresh = () => {
      cancelAnimationFrame(frame)
      lastFrame = 0
      draw()
      if (visible && !document.hidden && !motion.matches && !paused) frame = requestAnimationFrame(tick)
    }
    const resize = new ResizeObserver(() => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      el.width = Math.round(el.clientWidth * ratio)
      el.height = Math.round(el.clientHeight * ratio)
      draw()
    })
    resize.observe(el)
    const viewport = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; refresh() })
    viewport.observe(el)
    const theme = new MutationObserver(draw)
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] })
    motion.addEventListener("change", refresh)
    document.addEventListener("visibilitychange", refresh)
    refresh()
    return () => {
      cancelAnimationFrame(frame)
      resize.disconnect()
      viewport.disconnect()
      theme.disconnect()
      motion.removeEventListener("change", refresh)
      document.removeEventListener("visibilitychange", refresh)
    }
  }, [paused])
  return <canvas ref={canvas} className={styles.system} aria-hidden="true" />
}
