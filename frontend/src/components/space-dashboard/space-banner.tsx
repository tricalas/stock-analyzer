"use client"

import { useState } from "react"
import { Pause, Play } from "lucide-react"
import styles from "./space-banner.module.css"

export function SpaceBanner() {
  const [paused, setPaused] = useState(false)
  const motionLabel = paused ? "배너 애니메이션 재생" : "배너 애니메이션 일시정지"

  return (
    <header aria-labelledby="space-title" className={styles.banner} data-paused={paused}>
      <h1 id="space-title" className={styles.title}>Tricalas <em>Space</em></h1>
      <div className={styles.sky} aria-hidden="true">
        <div className={styles.system}>
          <div className={styles.plane}>
            <span className={styles.orbit} />
            <span className={styles.orbit} />
            <span className={styles.orbit} />
          </div>
          <div className={styles.planet} />
        </div>
      </div>
      <button type="button" className={styles.control} aria-label={motionLabel} title={motionLabel}
        onClick={() => setPaused(value => !value)}>
        {paused ? <Play size={15} /> : <Pause size={15} />}
      </button>
    </header>
  )
}
