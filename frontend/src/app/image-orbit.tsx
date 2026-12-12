'use client';

import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent } from 'react';
import { ChevronLeft, ChevronRight, MoveHorizontal } from 'lucide-react';
import styles from './space.module.css';

const frames = ['facade', 'alpine', 'chrome', 'fern', 'amber', 'staircase'];
const step = (2 * Math.PI) / frames.length;

export default function ImageOrbit() {
  const [rotation, setRotation] = useState(0);
  const [scrollAngle, setScrollAngle] = useState(0);
  const orbit = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; angle: number } | null>(null);

  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    function updateScrollAngle() {
      const scene = orbit.current;
      if (!scene) return;
      const progress = Math.min(1, Math.max(0, -scene.getBoundingClientRect().top / scene.clientHeight));
      setScrollAngle(motion.matches ? 0 : progress * step);
    }
    updateScrollAngle();
    window.addEventListener('scroll', updateScrollAngle, { passive: true });
    motion.addEventListener('change', updateScrollAngle);
    return () => {
      window.removeEventListener('scroll', updateScrollAngle);
      motion.removeEventListener('change', updateScrollAngle);
    };
  }, []);

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    drag.current = { x: event.clientX, angle: rotation };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function dragOrbit(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || !drag.current) return;
    const distance = (event.clientX - drag.current.x) / event.currentTarget.clientWidth;
    setRotation(drag.current.angle + distance * Math.PI * 2);
  }

  return (
    <>
      <div ref={orbit} aria-hidden="true" className={styles.orbit} onPointerDown={startDrag}
        onPointerMove={dragOrbit} onLostPointerCapture={() => { drag.current = null; }}>
        {frames.map((name, index) => {
          const angle = index * step + rotation + scrollAngle - 0.36;
          const depth = (1 + Math.cos(angle + 0.55)) / 2;
          const style = {
            '--x': Math.cos(angle), '--y': Math.sin(angle),
            '--scale': 0.6 + depth * 0.48, '--tilt': Math.sin(angle) * 11 + 'deg',
            '--yaw': Math.cos(angle) * -17 + 'deg', zIndex: Math.round(depth * 10),
          } as CSSProperties;
          return <img key={name} className={styles.frame} style={style}
            src={'/space/' + name + '.webp'} width="400" height="400" alt="" draggable={false} />;
        })}
      </div>
      <div className={styles.controls}>
        <span className={styles.hint}><MoveHorizontal size={17} /> 드래그로 회전</span>
        <button type="button" aria-label="이미지 나선 왼쪽으로 회전" onClick={() => setRotation(rotation - step)}><ChevronLeft size={18} /></button>
        <button type="button" aria-label="이미지 나선 오른쪽으로 회전" onClick={() => setRotation(rotation + step)}><ChevronRight size={18} /></button>
      </div>
    </>
  );
}
