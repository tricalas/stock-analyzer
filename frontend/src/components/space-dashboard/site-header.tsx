"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useAuth } from "@/contexts/AuthContext"
import { Button } from "@/components/ui/button"
import ThemeToggle from "@/components/ThemeToggle"
import { Separator } from "@/components/ui/separator"
import { SidebarTrigger } from "@/components/ui/sidebar"

export function SiteHeader() {
  const { isAuthenticated, loading } = useAuth()
  const pathname = usePathname()

  const section = pathname.startsWith("/settings") ? "관리자 설정" : pathname === "/profile" ? "프로필" : "주식 분석"
  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4 lg:px-6">
      <SidebarTrigger className="-ml-1" />
      <Separator orientation="vertical" className="mx-2 data-[orientation=vertical]:h-4" />
      <Link href="/" className="truncate font-semibold tracking-tight">Tricalas Space</Link>
      {pathname !== "/" && pathname !== "/login" && (
        <span className="hidden items-center gap-2 text-sm text-muted-foreground sm:flex"><span aria-hidden="true">/</span>{section}</span>
      )}
      <div className="ml-auto flex shrink-0 items-center gap-2">
        <ThemeToggle />
        {!loading && !isAuthenticated && pathname === "/" && (
          <Button asChild variant="outline" size="sm"><Link href="/login">로그인</Link></Button>
        )}
      </div>
    </header>
  )
}
