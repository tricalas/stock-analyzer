'use client';

import Link from 'next/link';
import { ArrowDownRight, ArrowRight, ChevronDown, Globe2, Home, LogIn, LogOut, Menu, Network, Orbit, Settings, Star, Tag, UserRound } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useTags } from '@/contexts/TagContext';
import { navigationTags } from '@/lib/tag-navigation';
import { interests } from '@/components/space-dashboard/interests';
import SolarNavigation from '@/components/SolarNavigation';
import SearchBar from '@/components/SearchBar';
import { Toaster } from '@/components/ui/sonner';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import styles from './solar-home.module.css';

const navigation = [
  { title: '미국 주식', href: '/stocks', icon: Globe2 },
  { title: '한국 주식', href: '/stocks/kr', icon: Globe2 },
  { title: '지식그래프', href: '/knowledge', icon: Network },
];

export default function HomePage() {
  const { user, logout, isAuthenticated, loading } = useAuth();
  const { tags } = useTags();
  const visibleTags = navigationTags(tags);
  const favoriteTag = visibleTags.find(tag => tag.name === 'favorite' || tag.name === 'favorites');

  return (
    <main className={styles.home} data-solar-home>
      <div className={styles.space} aria-hidden="true" />
      <header className={styles.header}>
        <Link href="/" className={styles.brand} aria-label="Tricalas공간 홈">
          <span className={styles.brandMark}><Orbit size={27} strokeWidth={1.7} /></span>
          <span>Tricalas공간</span>
        </Link>
        <nav className={styles.navigation} aria-label="주 메뉴">
          <Link href="/" aria-current="page" className={styles.activeNav}>홈</Link>
          {navigation.map(item => <Link href={item.href} key={item.href}>{item.title}</Link>)}
        </nav>
        {isAuthenticated && <div className={styles.stockSearch}><SearchBar /></div>}
        <div className={styles.headerActions}>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className={styles.menuButton} aria-label="전체 메뉴"><Menu size={20} /><span>메뉴</span></button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" sideOffset={10} className="w-60 max-h-[75dvh] overflow-y-auto">
              <DropdownMenuItem asChild><Link href="/"><Home />홈</Link></DropdownMenuItem>
              {interests.flatMap(interest => interest.groups).map(group => (
                <div key={group.label}>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel>{group.label}</DropdownMenuLabel>
                  {group.links.map(({title, href, icon: Icon}) => <DropdownMenuItem key={href} asChild><Link href={href}><Icon />{title}</Link></DropdownMenuItem>)}
                </div>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild><Link href={favoriteTag ? `/tags/${encodeURIComponent(favoriteTag.name)}` : '/tags/favorite'}><Star />관심 종목</Link></DropdownMenuItem>
              {visibleTags.filter(tag => tag !== favoriteTag).map(tag => <DropdownMenuItem key={tag.id} asChild><Link href={`/tags/${encodeURIComponent(tag.name)}`}><Tag />{tag.display_name}</Link></DropdownMenuItem>)}
              {user?.is_admin && <><DropdownMenuSeparator /><DropdownMenuItem asChild><Link href="/settings"><Settings />설정</Link></DropdownMenuItem></>}
            </DropdownMenuContent>
          </DropdownMenu>
          {isAuthenticated && user ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" className={styles.profileButton} aria-label="계정 메뉴">
                  <span className={styles.avatar}>{user.nickname?.slice(0, 1).toUpperCase() || <UserRound size={17} />}</span>
                  <span className={styles.profileName}>{user.nickname}</span>
                  <ChevronDown size={14} className={styles.profileChevron} />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" sideOffset={10} className="w-48">
                <DropdownMenuLabel>{user.nickname}</DropdownMenuLabel>
                <DropdownMenuItem asChild><Link href="/profile"><UserRound />프로필</Link></DropdownMenuItem>
                {user.is_admin && <DropdownMenuItem asChild><Link href="/settings"><Settings />설정</Link></DropdownMenuItem>}
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={logout}><LogOut />로그아웃</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : !loading ? (
            <Link href="/login" className={styles.profileButton} aria-label="로그인"><LogIn size={17} /><span>로그인</span></Link>
          ) : <span className={styles.avatar} aria-label="로그인 상태 확인 중"><UserRound size={17}/></span>}
        </div>
      </header>

      <section className={styles.content} aria-label="투자 탐색 홈">
        <div className={styles.intro}>
          <h1>투자의<br /><span>새로운 궤도.</span></h1>
          <p className={styles.subtitle}>시장을 탐색하고, 새로운 투자 기회를 발견하세요.</p>
          <Link className={styles.primaryLink} href="/stocks">전체 종목 탐색 <ArrowRight size={18} /></Link>
        </div>

        <SolarNavigation favoriteHref={favoriteTag ? `/tags/${encodeURIComponent(favoriteTag.name)}` : '/tags/favorite'} />
      </section>

      <footer className={styles.footer}>
        <p className={styles.hint}><ArrowDownRight size={16} /> 행성을 선택하면 카메라가 이동합니다. 원하는 화면을 열어보세요.</p>
        {visibleTags.length > 0 && (
          <nav className={styles.tags} aria-label="내 태그">
            <span className={styles.tagHeading}><Tag size={14} /> 내 태그</span>
            <div className={styles.tagLinks}>
              {visibleTags.map(tag => <Link key={tag.id} href={`/tags/${encodeURIComponent(tag.name)}`}>{tag.display_name}</Link>)}
            </div>
          </nav>
        )}
      </footer>
      <Toaster position="top-center" />
    </main>
  );
}
