'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight, ArrowUpRight, Crosshair, Hand, Maximize2, Minimize2, Minus, Mouse, Plus, RotateCcw, X } from 'lucide-react';
import { mountSolarScene, MAX_ZOOM, MIN_ZOOM, type PlanetId, type SolarSceneController } from '@/lib/solarScene';
import styles from '@/app/solar-home.module.css';
import { toast } from 'sonner';

export const SOLAR_LINKS: {id: PlanetId; title: string; description: string; detail: string; href: string; accent: string}[] = [
  { id: 'earth', title: '전체 종목', description: '미국 주식 탐색', detail: '미국 시장의 종목을 검색하고 시가총액, 주가와 차트를 비교하세요.', href: '/stocks', accent: '#8ccaff' },
  { id: 'mars', title: '미국 90일', description: '이동평균 분석', detail: '종가가 90일 이동평균선에서 ±2% 이내인 미국 종목을 확인하세요.', href: '/ma90', accent: '#ffb18d' },
  { id: 'jupiter', title: '한국 90일', description: '이동평균 분석', detail: '종가가 90일 이동평균선에서 ±2% 이내인 한국 종목을 확인하세요.', href: '/ma90/kr', accent: '#edc69d' },
  { id: 'saturn', title: '관심 종목', description: '내 관심 목록', detail: '관심 태그를 지정한 종목을 모아보고 자세히 분석하세요.', href: '/tags/favorite', accent: '#f9da96' },
];

export default function SolarNavigation({ favoriteHref = '/tags/favorite' }: { favoriteHref?: string }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<SolarSceneController | null>(null);
  const [zoom, setZoom] = useState(100);
  const [fullscreen, setFullscreen] = useState(false);
  const [selected, setSelected] = useState<PlanetId | null>(null);
  const chosen = SOLAR_LINKS.find(planet => planet.id === selected);

  useEffect(() => {
    if (!stageRef.current) return;
    const scene = mountSolarScene(stageRef.current, setZoom);
    sceneRef.current = scene;
    return () => { scene.destroy(); sceneRef.current = null; };
  }, []);

  useEffect(() => {
    const sync = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', sync);
    sync();
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
      else toast.info('브라우저에서 전체화면 모드를 실행해 주세요.');
    } catch {
      toast.info('브라우저가 전체화면 전환을 허용하지 않습니다.');
    }
  }

  function choose(id: PlanetId) {
    setSelected(id);
    sceneRef.current?.select(id);
  }
  function reset() {
    setSelected(null);
    sceneRef.current?.reset();
  }
  function closeSelection() {
    setSelected(null);
    sceneRef.current?.select(null);
  }
  return (
    <div
      className={styles.system}
      ref={stageRef}
      tabIndex={0}
      aria-label="3D 태양계 탐색. 방향키로 회전, 더하기와 빼기 키로 확대 및 축소, Escape 키로 초기화"
      onKeyDown={(event) => {
        if (event.key === 'Escape') { reset(); event.preventDefault(); return; }
        if ((event.target as HTMLElement).closest('button,a')) return;
        switch (event.key) {
          case 'ArrowLeft': sceneRef.current?.rotateBy(-.2, 0); break;
          case 'ArrowRight': sceneRef.current?.rotateBy(.2, 0); break;
          case 'ArrowUp': sceneRef.current?.rotateBy(0, -.13); break;
          case 'ArrowDown': sceneRef.current?.rotateBy(0, .13); break;
          case '+': case '=': sceneRef.current?.zoomBy(.12); break;
          case '-': sceneRef.current?.zoomBy(-.12); break;
          default: return;
        }
        event.preventDefault();
      }}
    >
      <canvas className={styles.orbitCanvas} data-solar-orbits aria-hidden="true" />
      <div className={styles.sun} data-solar-body="sun" aria-hidden="true">
        <div className={styles.sunHalo} />
        <Image src="/solar/v2/sun.webp" alt="" width={494} height={494} priority unoptimized className={styles.sunImage} />
      </div>
      {SOLAR_LINKS.map(planet => (
        <button
          type="button" key={planet.id} data-solar-body={planet.id}
          className={`${styles.planetLink} ${styles[planet.id]} ${selected === planet.id ? styles.selected : ''}`}
          style={{ '--planet-accent': planet.accent } as React.CSSProperties}
          aria-label={`${planet.title}: ${planet.description}`}
          aria-pressed={selected === planet.id}
          onClick={() => choose(planet.id)}
        >
          <span className={styles.planetVisual}>
            <span className={styles.planetFocusRing} aria-hidden="true" />
            <Image src={`/solar/v2/${planet.id}.webp`} alt="" width={568} height={568} priority unoptimized className={styles.planetImage} draggable={false} />
          </span>
          <span className={styles.planetLabel} data-solar-label>
            <span className={styles.planetTitle}><span className={styles.labelDot} />{planet.title}<ArrowUpRight size={13} aria-hidden="true" /></span>
            <span className={styles.planetDescription}>{planet.description}</span>
          </span>
        </button>
      ))}
      <div className={styles.sceneControls} data-solar-control>
        <button type="button" onClick={toggleFullscreen} className={styles.resetButton} title={fullscreen ? '전체화면 종료' : '전체화면'} aria-label={fullscreen ? '전체화면 종료' : '전체화면'}>{fullscreen ? <Minimize2 size={17} /> : <Maximize2 size={17} />}</button>
        <button type="button" onClick={reset} className={styles.resetButton} title="초기 시점" aria-label="태양계 시점 초기화"><RotateCcw size={16} /></button>
        <div className={styles.zoomControls}>
          <button type="button" onClick={() => sceneRef.current?.zoomBy(-.12)} aria-label="축소" title="축소" disabled={zoom <= Math.round(MIN_ZOOM * 100)}><Minus size={16} /></button>
          <output aria-label="현재 확대율">{zoom}%</output>
          <button type="button" onClick={() => sceneRef.current?.zoomBy(.12)} aria-label="확대" title="확대" disabled={zoom >= Math.round(MAX_ZOOM * 100)}><Plus size={16} /></button>
        </div>
      </div>
      <div className={styles.sceneHint} aria-hidden="true"><Hand size={14} /> 드래그로 회전 <span /> <Mouse size={14} /> 휠로 확대</div>
      {chosen && (
        <section className={styles.planetPanel} data-solar-control data-solar-panel style={{ '--planet-accent': chosen.accent } as React.CSSProperties} aria-label={`${chosen.title} 선택됨`}>
          <div className={styles.panelImage}><Image src={`/solar/v2/${chosen.id}.webp`} alt="" width={90} height={90} unoptimized /></div>
          <div className={styles.panelContent}>
            <div className={styles.panelTitle}><Crosshair size={15}/><h2>{chosen.title}</h2></div>
            <p>{chosen.detail}</p>
            <Link className={styles.panelLink} href={chosen.id === 'saturn' ? favoriteHref : chosen.href}>{chosen.title} 열기 <ArrowRight size={15}/></Link>
          </div>
          <button type="button" className={styles.panelClose} onClick={closeSelection} aria-label="행성 선택 취소"><X size={17}/></button>
        </section>
      )}
    </div>
  );
}
