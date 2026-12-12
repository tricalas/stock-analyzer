import Link from 'next/link';
import { ArrowDown, ArrowUpRight } from 'lucide-react';
import ImageOrbit from './image-orbit';
import styles from './space.module.css';

const collection = [
  { title: '주식 분석', description: '종목을 살펴보고 가격과 시그널의 흐름을 읽는 도구.', href: '/stocks' },
];

export default function Home() {
  return (
    <main className={styles.space}>
      <section className={styles.hero} aria-labelledby="space-title">
        <header className={styles.header}>
          <a className={styles.mark} href="/" aria-label="Tricalas Space 홈">T<span>/</span>S</a>
          <a className={styles.navLink} href="#collection">컬렉션 <ArrowDown size={15} /></a>
        </header>
        <ImageOrbit />
        <div className={styles.intro}>
          <h1 id="space-title">Tricalas <em>Space</em></h1>
          <p>관심이 닿는 곳을 모아두는 개인 공간.</p>
          <a href="#collection" className={styles.explore}>둘러보기 <ArrowDown size={16} /></a>
        </div>
      </section>
      <section id="collection" className={styles.collection} aria-labelledby="collection-title">
        <h2 id="collection-title">컬렉션</h2>
        {collection.map((entry) => (
          <Link className={styles.entry} key={entry.href} href={entry.href} prefetch={false}>
            <div><h3>{entry.title}</h3><p>{entry.description}</p></div>
            <ArrowUpRight aria-hidden="true" />
          </Link>
        ))}
      </section>
    </main>
  );
}
