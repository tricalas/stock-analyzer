"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { LogOut } from "lucide-react"
import { useAuth } from "@/contexts/AuthContext"
import { Button } from "@/components/ui/button"
import ThemeToggle from "@/components/ThemeToggle"
import { Separator } from "@/components/ui/separator"
import { SidebarTrigger } from "@/components/ui/sidebar"

export function SiteHeader({ title }: { title?: string }) {
  const { isAuthenticated, loading, logout } = useAuth()
  const pathname = usePathname()

  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4 lg:px-6">
      <SidebarTrigger className="-ml-1" />
      <Separator orientation="vertical" className="mx-2 data-[orientation=vertical]:h-4" />
      {title ? <h1 className="text-base font-semibold">{title}</h1> : <span className="font-semibold">Tricalas Space</span>}
      <div className="ml-auto flex shrink-0 items-center gap-2">
        <ThemeToggle />
        {isAuthenticated && (
          <Button type="button" variant="outline" size="sm" onClick={logout}><LogOut aria-hidden="true" />로그아웃</Button>
        )}
        {!loading && !isAuthenticated && pathname === "/" && (
          <Button asChild variant="outline" size="sm"><Link href="/login">로그인</Link></Button>
        )}
      </div>
    </header>
  )
}
