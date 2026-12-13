"use client"

import { useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { ChevronRight, House, LogIn, LogOut, UserCircle, type LucideIcon } from "lucide-react"
import { useAuth } from "@/contexts/AuthContext"
import { Button } from "@/components/ui/button"
import ThemeToggle from "@/components/ThemeToggle"
import { interests } from "./interests"
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupLabel, SidebarHeader,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarTrigger, useSidebar,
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
          const active = pathname === href || (href === "/signals" && /^\/signals\/\d+$/.test(pathname)) || (href === "/signals/kr" && pathname.startsWith("/signals/kr/"))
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
  const { isMobile, open, setOpen, openMobile, setOpenMobile } = useSidebar()
  const [panel, setPanel] = useState(onHome ? "home" :
    pathname === "/profile" || pathname.startsWith("/settings") ? "account" :
    (interests.find(item => item.href === pathname)?.href ?? interests[0].href))
  const interest = interests.find(item => item.href === panel)
  const title = interest?.title ?? (panel === "account" ? "프로필" : "공간 홈")

  function showPanel(next: string) {
    setPanel(next)
    if (isMobile) setOpenMobile(true)
    else setOpen(true)
  }

  const expanded = isMobile ? openMobile : open
  const toggleLabel = expanded ? "사이드바 접기" : "사이드바 펼치기"
  const floatingToggle = (
    <SidebarTrigger
      aria-expanded={expanded}
      aria-label={toggleLabel}
      title={toggleLabel}
      className="absolute top-3 right-0 z-10 size-7 translate-x-1/2 rounded-full border border-sidebar-border bg-sidebar text-sidebar-foreground shadow-sm hover:bg-sidebar-accent dark:hover:bg-sidebar-accent"
    />
  )
  const railButton = "size-10 shrink-0 justify-center rounded-lg p-0 group-data-[collapsible=icon]:size-10! group-data-[collapsible=icon]:p-0! [&>svg]:size-5"
  const rail = (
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
        <ThemeToggle />
        <Button type="button" variant={panel === "account" ? "secondary" : "ghost"}
          aria-pressed={panel === "account"} onClick={() => showPanel("account")}
          className="h-12 w-10 flex-col gap-0.5 px-0 text-[11px]">
          <UserCircle aria-hidden="true" className="size-5" />프로필
        </Button>
      </SidebarFooter>
    </Sidebar>
  )

  return (
    <>
      <div className="w-14 shrink-0 md:hidden">
        {!openMobile && (
          <div className="fixed inset-y-0 left-0 z-20 h-dvh">
            {rail}
            {floatingToggle}
          </div>
        )}
      </div>
      <Sidebar collapsible="icon">
        <div className="flex h-full min-h-0 overflow-hidden">
          {rail}

          <Sidebar collapsible="none" role="navigation" aria-label={panel === "account" ? "계정 메뉴" : `${title} 메뉴`}
            className="min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
            <SidebarHeader className="h-[3.25rem] shrink-0 justify-center pr-6 pl-4">
              <h2 className="truncate text-base font-semibold">{title}</h2>
            </SidebarHeader>
            <SidebarContent>
              {panel === "home" && <SidebarGroup>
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
              {interest?.groups.map(group => <MenuGroup key={group.label} label={group.label} links={group.links} />)}
              {panel === interests[0].href && tagLinks.length > 0 && <MenuGroup label="내 태그" links={tagLinks} />}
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
            {panel === "home" && !loading && !isAuthenticated && <SidebarFooter className="border-t">
              <SidebarMenuButton asChild>
                <Link href="/login" onClick={() => setOpenMobile(false)}><LogIn />로그인</Link>
              </SidebarMenuButton>
            </SidebarFooter>}
            {panel === "account" && isAuthenticated && <SidebarFooter className="border-t">
              <SidebarMenuButton onClick={logout}><LogOut />로그아웃</SidebarMenuButton>
            </SidebarFooter>}
          </Sidebar>
        </div>
        {floatingToggle}
      </Sidebar>
    </>
  )
}
