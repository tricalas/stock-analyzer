'use client';

import Link from 'next/link';
import { AlertCircle, ThumbsDown, ArrowUpRight } from 'lucide-react';

export default function HiddenTagsPage() {
  const hiddenTags = [
    {
      name: '에러 종목',
      description: '데이터 수집 중 에러가 발생한 종목들입니다.',
      href: '/tags/error',
      icon: AlertCircle,
      color: 'text-red-600 dark:text-red-400',
    },
    {
      name: '제외 종목',
      description: '분석에서 제외된 종목들입니다.',
      href: '/tags/dislike',
      icon: ThumbsDown,
      color: 'text-orange-600 dark:text-orange-400',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="space-page-title">에러·제외 태그</h1>
        <p className="text-sm text-muted-foreground mt-1">
          투자 메뉴의 ‘내 태그’에서도 에러와 제외 종목을 확인할 수 있습니다.
        </p>
      </div>

      {/* 태그 카드 목록 */}
      <div className="grid gap-4 md:grid-cols-2">
        {hiddenTags.map((tag) => {
          const Icon = tag.icon;
          return (
            <Link key={tag.href} href={tag.href}
              className="space-panel flex items-start gap-4 p-5 transition-colors hover:border-primary/40 focus-visible:outline-ring">
              <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-muted">
                <Icon className={`size-5 ${tag.color}`} />
              </span>
              <div>
                <h2 className="font-semibold">{tag.name}</h2>
                <p className="mt-1 text-sm text-muted-foreground">{tag.description}</p>
              </div>
              <ArrowUpRight aria-hidden="true" className="ml-auto size-4 shrink-0 text-muted-foreground" />
            </Link>
          );
        })}
      </div>

    </div>
  );
}
