"use client"

import { useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { ChevronRight, House, LogOut, UserCircle, type LucideIcon } from "lucide-react"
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

type AccountMenu = { name: string; links: MenuLink[]; logout: () => void }

export function SpaceSidebar({ account, tagLinks = [] }: { account?: AccountMenu; tagLinks?: MenuLink[] }) {
  const pathname = usePathname()
  const onHome = pathname === "/"
  const { setOpen, setOpenMobile } = useSidebar()
  const [panel, setPanel] = useState(onHome ? "home" :
    pathname === "/profile" || pathname.startsWith("/settings") ? "account" : "/stocks/dashboard")
  const interest = interests.find(item => item.href === panel)
  const title = interest?.title ?? (panel === "account" ? "내 계정" : "공간 홈")

  function showPanel(next: string) {
    setPanel(next)
    setOpen(true)
  }

  const railButton = "size-10! justify-center rounded-lg p-0! [&>svg]:size-5"
  return (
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
          {account && <SidebarFooter>
            <SidebarMenuButton aria-label="내 계정" aria-pressed={panel === "account"} isActive={panel === "account"}
              tooltip={{ children: "내 계정", hidden: false }} className={railButton} onClick={() => showPanel("account")}>
              <UserCircle />
            </SidebarMenuButton>
          </SidebarFooter>}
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
            {panel === "account" && account && <MenuGroup label={account.name} links={account.links} />}
          </SidebarContent>
          {panel === "account" && account && <SidebarFooter className="border-t">
            <SidebarMenuButton onClick={account.logout}><LogOut />로그아웃</SidebarMenuButton>
          </SidebarFooter>}
        </Sidebar>
      </div>
    </Sidebar>
  )
}
