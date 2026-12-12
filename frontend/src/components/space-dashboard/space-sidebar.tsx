"use client"

import { useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { ChevronRight, House, LogOut, UserCircle, type LucideIcon } from "lucide-react"
import { useAuth } from "@/contexts/AuthContext"
import { Button } from "@/components/ui/button"
import { interests } from "./interests"
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupLabel, SidebarHeader,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar,
} from "@/components/ui/sidebar"

export type MenuLink = { title: string; href: string; icon: LucideIcon; badge?: number }
function MenuGroup({ label, links }: { label: string; links: MenuLink[] }) {
  const pathname = usePathname()
  const { setOpenMobile } = useSidebar()
  return (
    <SidebarGroup>
      <SidebarGroupLabel>{label}</SidebarGroupLabel>
      <SidebarMenu>
        {links.map(({ title, href, icon: Icon, badge }) => {
          const active = pathname === href || (href === "/signals" && pathname.startsWith("/signals/"))
          return (
            <SidebarMenuItem key={href}>
              <SidebarMenuButton asChild isActive={active} className="h-9">
                <Link href={href} prefetch={false} onClick={() => setOpenMobile(false)} aria-current={active ? "page" : undefined}>
                  <Icon /><span>{title}</span>
                  {!!badge && <span className="ml-auto rounded bg-sidebar-accent px-1.5 text-xs">{badge}</span>}
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          )
        })}
      </SidebarMenu>
    </SidebarGroup>
  )
}

const profileLink = { title: "프로필", href: "/profile", icon: UserCircle }

export function SpaceSidebar({ adminLinks = [], tagLinks = [] }: { adminLinks?: MenuLink[]; tagLinks?: MenuLink[] }) {
  const pathname = usePathname()
  const { user, isAuthenticated, loading, logout } = useAuth()
  const onHome = pathname === "/"
  const { setOpen, openMobile, setOpenMobile } = useSidebar()
  const [panel, setPanel] = useState(onHome ? "home" :
    pathname === "/profile" || pathname.startsWith("/settings") ? "account" : "/stocks/dashboard")
  const interest = interests.find(item => item.href === panel)
  const title = interest?.title ?? (panel === "account" ? "프로필" : "공간 홈")

  function showPanel(next: string) {
    setPanel(next)
    setOpen(true)
  }

  const railButton = "size-10! justify-center rounded-lg p-0! [&>svg]:size-5"
  return (
    <>
      {!openMobile && <Button type="button" variant="outline" aria-haspopup="dialog"
        className="fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-3 z-30 rounded-full shadow-sm md:hidden"
        onClick={() => { setPanel("account"); setOpenMobile(true) }}>
        <UserCircle aria-hidden="true" />프로필
      </Button>}
      <Sidebar collapsible="icon" className="overflow-hidden">
        <div className="flex h-full min-h-0">
          <Sidebar collapsible="none" role="navigation" aria-label="공간 탐색" className="w-14 shrink-0 items-center border-r border-sidebar-border py-2">
            <SidebarHeader>
              {onHome ? (
                <SidebarMenuButton aria-label="공간 홈" aria-pressed={panel === "home"} isActive={panel === "home"}
                  tooltip={{ children: "공간 홈", hidden: false }} className={railButton} onClick={() => showPanel("home")}><House /></SidebarMenuButton>
              ) : (
                <SidebarMenuButton asChild tooltip={{ children: "공간 홈", hidden: false }} className={railButton}>
                  <Link href="/" aria-label="공간 홈" onClick={() => setOpenMobile(false)}><House /></Link>
                </SidebarMenuButton>
              )}
            </SidebarHeader>
            <SidebarContent className="p-2">
              {interests.map(({ href, title, icon: Icon }) => (
                <SidebarMenuButton key={href} aria-label={title} aria-pressed={panel === href} isActive={panel === href}
                  tooltip={{ children: title, hidden: false }} className={railButton} onClick={() => showPanel(href)}>
                  <Icon />
                </SidebarMenuButton>
              ))}
            </SidebarContent>
            <SidebarFooter className="shrink-0">
              <Button type="button" variant={panel === "account" ? "secondary" : "ghost"}
                aria-pressed={panel === "account"} onClick={() => showPanel("account")}
                className="h-12 w-10 flex-col gap-0.5 px-0 text-[11px]">
                <UserCircle aria-hidden="true" className="size-5" />프로필
              </Button>
            </SidebarFooter>
          </Sidebar>

          <Sidebar collapsible="none" role="navigation" aria-label={panel === "account" ? "계정 메뉴" : `${title} 메뉴`}
            className="min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
            <SidebarHeader className="gap-1 border-b border-sidebar-border px-4 py-4">
              <span className="text-xs text-muted-foreground">Tricalas Space</span>
              <span className="text-lg font-semibold">{title}</span>
            </SidebarHeader>
            <SidebarContent>
              {panel === "home" && <SidebarGroup>
                <SidebarGroupLabel>내 관심사</SidebarGroupLabel>
                <SidebarMenu>
                  {interests.map(({ href, title, icon: Icon }) => (
                    <SidebarMenuItem key={href}>
                      <SidebarMenuButton className="h-9" onClick={() => showPanel(href)}>
                        <Icon /><span>{title}</span><ChevronRight className="ml-auto text-muted-foreground" />
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroup>}
              {interest && <MenuGroup label={interest.menuLabel} links={interest.menu} />}
              {panel === "/stocks/dashboard" && tagLinks.length > 0 && <MenuGroup label="내 태그" links={tagLinks} />}
              {panel === "account" && isAuthenticated && <MenuGroup label={user?.nickname || "내 계정"} links={[profileLink]} />}
              {panel === "account" && adminLinks.length > 0 && <MenuGroup label="관리자 설정" links={adminLinks} />}
              {panel === "account" && !loading && !isAuthenticated && <SidebarGroup>
                <SidebarMenuButton asChild>
                  <Link href={pathname === "/login" ? "#" : "/login"} onClick={event => {
                    if (pathname === "/login") event.preventDefault()
                    setOpenMobile(false)
                  }}>로그인</Link>
                </SidebarMenuButton>
              </SidebarGroup>}
            </SidebarContent>
            {panel === "account" && isAuthenticated && <SidebarFooter className="border-t">
              <SidebarMenuButton onClick={logout}><LogOut />로그아웃</SidebarMenuButton>
            </SidebarFooter>}
          </Sidebar>
        </div>
      </Sidebar>
    </>
  )
}
