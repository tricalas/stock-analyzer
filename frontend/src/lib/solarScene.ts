/** Perspective camera for the solar-system home. Bodies are photoreal billboards
 * positioned in 3D; paths and dust are projected from the same orbital plane. */
export type PlanetId = 'mars' | 'earth' | 'jupiter' | 'saturn';
export type BodyId = PlanetId | 'sun';
export type Camera = { yaw: number; pitch: number; zoom: number; panX: number; panY: number };
export type Projection = { x: number; y: number; depth: number; scale: number };
export const INITIAL_CAMERA: Camera = { yaw: 0, pitch: .66, zoom: 1, panX: 0, panY: 0 };
export const SOLAR_BODIES: { id: BodyId; radius: number; angle: number; diameter: number; color: string }[] = [
  { id: 'sun', radius: 0, angle: 0, diameter: 320, color: '#ffbf72' },
  { id: 'mars', radius: 202, angle: 3.56, diameter: 79, color: '#f4a078' },
  { id: 'earth', radius: 306, angle: -.87, diameter: 128, color: '#73c9ff' },
  { id: 'jupiter', radius: 400, angle: .55, diameter: 155, color: '#eac19e' },
  { id: 'saturn', radius: 480, angle: 2.25, diameter: 211, color: '#f8d69a' },
];

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
export const MIN_ZOOM = .72;
export const MAX_ZOOM = 1.25;
export const clampZoom = (zoom: number) => clamp(zoom, MIN_ZOOM, MAX_ZOOM);
export type SolarFrame = { scale: number; offsetX: number; offsetY: number };
export type FrameOptions = { topInset?: number; bottomInset?: number; labelWidth?: number; labelHeight?: number };

function rawProjection(x: number, z: number, camera: Camera): Projection {
  const rx = x * Math.cos(camera.yaw) - z * Math.sin(camera.yaw);
  const rz = x * Math.sin(camera.yaw) + z * Math.cos(camera.yaw);
  const ry = rz * Math.sin(camera.pitch);
  const depth = rz * Math.cos(camera.pitch);
  const perspective = 1500 / Math.max(720, 1500 - depth * camera.zoom);
  const scale = camera.zoom * perspective;
  const roll = -.15;
  return { x: (rx * Math.cos(roll) - ry * Math.sin(roll)) * scale, y: (rx * Math.sin(roll) + ry * Math.cos(roll)) * scale, depth, scale };
}

export function bodySize(body: typeof SOLAR_BODIES[number], projection: Projection, width: number, height: number) {
  const minimum = Math.min(width, height) < 300 ? 26 : 40;
  return Math.max(body.id === 'sun' ? minimum + 12 : minimum, body.diameter * projection.scale);
}

/** Fit the whole orbital envelope, including the planet sprites, hover rings and labels.
 * Zoom is relative to the available frame: even at MAX_ZOOM, no object can leave it. */
export function fitSolarFrame(width: number, height: number, camera: Camera, options: FrameOptions = {}): SolarFrame {
  const short = height < 300;
  const narrow = width < 500;
  const margin = Math.min(17, Math.max(6, Math.min(width, height) * .018));
  const top = Math.min(height * .23, options.topInset ?? (short ? 43 : 58));
  const bottom = Math.min(height * .58, options.bottomInset ?? (short ? 30 : 44));
  const labelWidth = options.labelWidth ?? (narrow ? 99 : 128);
  const labelHeight = options.labelHeight ?? (narrow ? 39 : 51);
  const areaWidth = Math.max(1, width - margin * 2);
  const areaHeight = Math.max(1, height - top - bottom - margin * 2);
  const centrePoints: Projection[] = [];
  // The largest orbital ring encloses all smaller orbits at every camera angle.
  const outer = SOLAR_BODIES[SOLAR_BODIES.length - 1].radius;
  for (let i = 0; i < 120; i++) {
    const a = i * Math.PI * 2 / 120;
    centrePoints.push(rawProjection(Math.cos(a) * outer, Math.sin(a) * outer, camera));
  }
  const ring = centrePoints.reduce((b,p) => ({ left: Math.min(b.left,p.x), right: Math.max(b.right,p.x), top: Math.min(b.top,p.y), bottom: Math.max(b.bottom,p.y) }), { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity });
  const bodies = SOLAR_BODIES.map(body => ({ body, p: rawProjection(Math.cos(body.angle) * body.radius, Math.sin(body.angle) * body.radius, camera) }));
  const bounds = (s: number) => {
    let left = ring.left * s - 3, right = ring.right * s + 3, y0 = ring.top * s - 3, y1 = ring.bottom * s + 3;
    for (const { body, p } of bodies) {
      const size = bodySize(body, { ...p, scale: p.scale * s }, width, height);
      const r = size * (body.id === 'sun' ? .53 : .67);
      const labelHalf = body.id === 'sun' ? 0 : labelWidth / 2;
      left = Math.min(left, p.x * s - Math.max(r, labelHalf));
      right = Math.max(right, p.x * s + Math.max(r, labelHalf));
      y0 = Math.min(y0, p.y * s - r);
      y1 = Math.max(y1, p.y * s + Math.max(r, body.id === 'sun' ? 0 : size / 2 + labelHeight));
    }
    return { left, right, top: y0, bottom: y1 };
  };
  let lo = 0, hi = Math.max(width, height) / 200;
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2, b = bounds(mid);
    if (b.right - b.left <= areaWidth && b.bottom - b.top <= areaHeight) lo = mid; else hi = mid;
  }
  const scale = Math.max(.001, lo * clampZoom(camera.zoom) / MAX_ZOOM);
  const b = bounds(scale);
  const freeX = Math.max(0, areaWidth - (b.right - b.left));
  const freeY = Math.max(0, areaHeight - (b.bottom - b.top));
  return {
    scale,
    offsetX: margin + freeX / 2 - b.left + clamp(camera.panX, -freeX / 2, freeX / 2),
    offsetY: top + margin + freeY / 2 - b.top + clamp(camera.panY, -freeY / 2, freeY / 2),
  };
}

export function projectPoint(x: number, z: number, height: number, width: number, camera: Camera, frame = fitSolarFrame(width, height, camera)): Projection {
  const p = rawProjection(x, z, camera);
  return { x: p.x * frame.scale + frame.offsetX, y: p.y * frame.scale + frame.offsetY, depth: p.depth, scale: p.scale * frame.scale };
}

export function projectBody(body: typeof SOLAR_BODIES[number], width: number, height: number, camera: Camera, frame = fitSolarFrame(width, height, camera)): Projection {
  return projectPoint(Math.cos(body.angle) * body.radius, Math.sin(body.angle) * body.radius, height, width, camera, frame);
}

export type SolarSceneController = {
  select: (id: PlanetId | null) => void;
  reset: () => void;
  zoomBy: (amount: number) => void;
  rotateBy: (yaw: number, pitch: number) => void;
  destroy: () => void;
};

export function mountSolarScene(stage: HTMLElement, onZoom: (zoom: number) => void): SolarSceneController {
  const canvas = stage.querySelector<HTMLCanvasElement>('[data-solar-orbits]');
  const context = canvas?.getContext('2d');
  const home = stage.closest<HTMLElement>('[data-solar-home]');
  const pointerSurface = home ?? stage;
  const elements = new Map(SOLAR_BODIES.map(body => [body.id, stage.querySelector<HTMLElement>(`[data-solar-body="${body.id}"]`)]));
  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  const camera = { ...INITIAL_CAMERA };
  const target = { ...INITIAL_CAMERA };
  let selection: PlanetId | null = null;
  let width = 1, height = 1, dpr = 1;
  let pointerX = 0, pointerY = 0;
  let drag: { id: number; x: number; y: number; yaw: number; pitch: number } | null = null;
  let frame = 0, lastTime = 0;
  let alive = true;
  let needsDraw = true;
  let intersecting = true;
  const TAU = Math.PI * 2;
  // Stable particle positions: a sparse asteroid belt, not random flickering noise.
  const seeds = Array.from({ length: 180 }, (_, i) => {
    const n = (v: number) => { const s = Math.sin(v * 91.713 + 17.173) * 43758.5453; return s - Math.floor(s); };
    return { angle: n(i + 1) * TAU, radius: 345 + n(i + 801) * 29, size: .48 + n(i + 301) * 1.15, light: .10 + n(i + 501) * .32 };
  });

  const resize = () => {
    const bounds = stage.getBoundingClientRect();
    width = Math.max(1, bounds.width); height = Math.max(1, bounds.height);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas) { canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr); }
    needsDraw = true;
  };
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(stage);
  resize();
  const intersectionObserver = new IntersectionObserver(entries => { intersecting = !!entries[0]?.isIntersecting; if (intersecting) needsDraw = true; });
  intersectionObserver.observe(stage);

  const setZoom = (zoom: number) => {
    target.zoom = clampZoom(zoom);
    needsDraw = true;
    onZoom(Math.round(target.zoom * 100));
  };
  const reset = () => {
    Object.assign(target, INITIAL_CAMERA);
    pointerX = 0; pointerY = 0; selection = null;
    setZoom(1);
  };
  const select = (id: PlanetId | null) => {
    selection = id;
    if (id) setZoom(Math.max(target.zoom, 1.16));
    else { target.panX = 0; target.panY = 0; setZoom(1); }
    needsDraw = true;
  };
  const rotateBy = (yaw: number, pitch: number) => {
    target.yaw += yaw;
    target.pitch = clamp(target.pitch + pitch, .16, 1.24);
    needsDraw = true;
  };

  function frameOptions(): FrameOptions {
    const panel = stage.querySelector<HTMLElement>('[data-solar-panel]');
    const rect = stage.getBoundingClientRect();
    const labels = Array.from(stage.querySelectorAll<HTMLElement>('[data-solar-label]'));
    const labelWidth = Math.max(0, ...labels.map(label => label.offsetWidth + 4));
    const labelHeight = Math.max(0, ...labels.map(label => label.offsetHeight + 6));
    return {
      ...(labelWidth > 0 ? { labelWidth, labelHeight } : {}),
      ...(panel ? { bottomInset: Math.max(44, rect.bottom - panel.getBoundingClientRect().top + 8) } : {}),
    };
  }

  function render() {
    const fitted = fitSolarFrame(width, height, camera, frameOptions());
    if (context) {
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      context.clearRect(0, 0, width, height);
      // Asteroid belt — all dots share the same perspective as the orbital paths.
      for (const dust of seeds) {
        const p = projectPoint(Math.cos(dust.angle) * dust.radius, Math.sin(dust.angle) * dust.radius, height, width, camera, fitted);
        if (p.x < 0 || p.x > width || p.y < 0 || p.y > height) continue;
        context.beginPath(); context.arc(p.x, p.y, Math.max(.35, dust.size * p.scale), 0, TAU);
        context.fillStyle = `rgba(207,192,168,${dust.light * (p.depth > 0 ? 1 : .55)})`; context.fill();
      }
      for (const body of SOLAR_BODIES) {
        if (!body.radius) continue;
        const points: Projection[] = [];
        for (let i = 0; i <= 120; i++) {
          const t = i / 120 * TAU;
          points.push(projectPoint(Math.cos(t) * body.radius, Math.sin(t) * body.radius, height, width, camera, fitted));
        }
        const selected = selection === body.id;
        // Back arcs are deliberately softer; front arcs are brighter/thicker.
        for (const near of [false, true]) {
          context.beginPath();
          for (let i = 1; i < points.length; i++) {
            const a = points[i - 1], b = points[i];
            if ((a.depth + b.depth >= 0) !== near) continue;
            context.moveTo(a.x, a.y); context.lineTo(b.x, b.y);
          }
          context.strokeStyle = selected ? `${body.color}${near ? 'd0' : '65'}` : near ? 'rgba(180,197,231,.28)' : 'rgba(137,158,198,.12)';
          context.lineWidth = selected ? (near ? 1.8 : 1.1) : near ? 1.05 : .7;
          if (selected) { context.shadowBlur = 12; context.shadowColor = body.color; }
          context.stroke(); context.shadowBlur = 0;
        }
        const dotAngle = body.angle + 1.1;
        const dot = projectPoint(Math.cos(dotAngle) * body.radius, Math.sin(dotAngle) * body.radius, height, width, camera, fitted);
        context.beginPath(); context.arc(dot.x, dot.y, selected ? 2.2 : 1.4, 0, TAU);
        context.fillStyle = selected ? body.color : 'rgba(183,205,241,.7)'; context.fill();
      }
    }
    for (const body of SOLAR_BODIES) {
      const element = elements.get(body.id);
      if (!element) continue;
      const p = projectBody(body, width, height, camera, fitted);
      const size = bodySize(body, p, width, height);
      element.style.left = `${p.x.toFixed(2)}px`;
      element.style.top = `${p.y.toFixed(2)}px`;
      element.style.width = `${size.toFixed(2)}px`;
      element.style.height = `${size.toFixed(2)}px`;
      element.style.zIndex = String(Math.round(1000 + p.depth));
    }
    home?.style.setProperty('--space-x', `${(media.matches ? 0 : -pointerX * 12 - Math.sin(camera.yaw) * 3).toFixed(2)}px`);
    home?.style.setProperty('--space-y', `${(media.matches ? 0 : -pointerY * 8 - (camera.pitch - INITIAL_CAMERA.pitch) * 12).toFixed(2)}px`);
    home?.style.setProperty('--space-scale', `${(1.05 + (camera.zoom - 1) * .035).toFixed(3)}`);
  }

  function tick(time: number) {
    if (!alive) return;
    const dt = lastTime ? Math.min(48, time - lastTime) : 16.7;
    lastTime = time;
    const reduced = media.matches;
    const ease = reduced ? 1 : 1 - Math.exp(-dt / 125);
    const yaw = target.yaw + (reduced ? 0 : pointerX * .19);
    const pitch = clamp(target.pitch + (reduced ? 0 : pointerY * .12), .12, 1.28);
    const proposed = { ...camera, yaw, pitch, zoom: target.zoom, panX: 0, panY: 0 };
    if (selection) {
      const chosen = SOLAR_BODIES.find(body => body.id === selection)!;
      const p = projectBody(chosen, width, height, proposed, fitSolarFrame(width, height, proposed, frameOptions()));
      // Try to approach the selected planet; fitSolarFrame clamps this pan so the entire system stays visible.
      target.panX = clamp(width * .52 - p.x, -width * .48, width * .48);
      target.panY = clamp(height * .40 - p.y, -height * .46, height * .46);
    }
    const goals = { yaw, pitch, zoom: target.zoom, panX: target.panX, panY: target.panY };
    let moving = false;
    (Object.keys(goals) as (keyof Camera)[]).forEach(key => {
      const delta = goals[key] - camera[key];
      if (Math.abs(delta) > (key === 'panX' || key === 'panY' ? .12 : .00015)) { camera[key] += delta * ease; moving = true; }
      else if (camera[key] !== goals[key]) { camera[key] = goals[key]; moving = true; }
    });
    if (intersecting && (moving || needsDraw)) { render(); needsDraw = false; }
    frame = requestAnimationFrame(tick);
  }

  const pointerMove = (e: PointerEvent) => {
    if (drag && drag.id === e.pointerId) {
      target.yaw = drag.yaw + (e.clientX - drag.x) * .006;
      target.pitch = clamp(drag.pitch + (e.clientY - drag.y) * .0045, .16, 1.24);
      needsDraw = true;
      return;
    }
    if (e.pointerType === 'touch') return;
    const rect = pointerSurface.getBoundingClientRect();
    pointerX = clamp((e.clientX - rect.left) / Math.max(1, rect.width) * 2 - 1, -1, 1);
    pointerY = clamp((e.clientY - rect.top) / Math.max(1, rect.height) * 2 - 1, -1, 1);
    needsDraw = true;
  };
  const pointerLeave = () => { if (!drag) { pointerX = 0; pointerY = 0; needsDraw = true; } };
  const pointerDown = (e: PointerEvent) => {
    if (e.button !== 0 || (e.target as Element).closest('button,a,input,[data-solar-control]')) return;
    pointerX = 0; pointerY = 0;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: target.yaw, pitch: target.pitch };
    stage.setPointerCapture(e.pointerId); stage.dataset.dragging = 'true';
  };
  const pointerUp = (e: PointerEvent) => {
    if (!drag || drag.id !== e.pointerId) return;
    drag = null; delete stage.dataset.dragging;
    if (stage.hasPointerCapture(e.pointerId)) stage.releasePointerCapture(e.pointerId);
    needsDraw = true;
  };
  const wheel = (event: WheelEvent) => {
    if ((event.target as Element).closest('[data-solar-control]')) return;
    event.preventDefault();
    const amount = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1);
    setZoom(target.zoom * Math.exp(-amount * .00145));
  };
  pointerSurface.addEventListener('pointermove', pointerMove);
  pointerSurface.addEventListener('pointerleave', pointerLeave);
  stage.addEventListener('pointerdown', pointerDown);
  stage.addEventListener('pointerup', pointerUp);
  stage.addEventListener('pointercancel', pointerUp);
  stage.addEventListener('lostpointercapture', pointerUp);
  stage.addEventListener('wheel', wheel, { passive: false });
  const reducedChange = () => { needsDraw = true; };
  media.addEventListener('change', reducedChange);
  render(); stage.dataset.loaded = 'true';
  frame = requestAnimationFrame(tick);
  return {
    select, reset, rotateBy, zoomBy: (amount) => setZoom(target.zoom + amount),
    destroy: () => {
      alive = false; cancelAnimationFrame(frame); resizeObserver.disconnect(); intersectionObserver.disconnect();
      pointerSurface.removeEventListener('pointermove', pointerMove); pointerSurface.removeEventListener('pointerleave', pointerLeave);
      stage.removeEventListener('pointerdown', pointerDown); stage.removeEventListener('pointerup', pointerUp);
      stage.removeEventListener('pointercancel', pointerUp); stage.removeEventListener('lostpointercapture', pointerUp);
      stage.removeEventListener('wheel', wheel); media.removeEventListener('change', reducedChange);
      delete stage.dataset.loaded;
    },
  };
}
