"use client"

import { useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import {
  Activity, AlertCircle, ChartNoAxesCombined, Eye, House, LayoutDashboard, LogOut, Settings,
  ShoppingCart, Star, Target, ThumbsDown, ThumbsUp, Trash2, TrendingUp, UserCircle, type LucideIcon,
} from "lucide-react"
import { useAuth } from "@/contexts/AuthContext"
import { useTags } from "@/contexts/TagContext"
import { operationsRequest, type OperationsOverview } from "@/lib/operations"
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupLabel, SidebarHeader,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar,
} from "@/components/ui/sidebar"
import { stockTools } from "./stock-tools"

type MenuLink = { title: string; href: string; icon: LucideIcon; badge?: number }
type Panel = "stocks" | "account"

const stockLinks: MenuLink[] = [
  { title: "주식 대시보드", href: "/stocks/dashboard", icon: LayoutDashboard },
  ...stockTools,
  { title: "90일 이동평균", href: "/ma90", icon: Target },
  { title: "200/90일 이동평균", href: "/ma200", icon: Target },
]
const tagIcons: Record<string, LucideIcon> = { Star, ThumbsDown, ShoppingCart, ThumbsUp, Eye, TrendingUp, AlertCircle, Trash2 }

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

export function AppSidebar() {
  const pathname = usePathname()
  const { user, logout } = useAuth()
  const { tags } = useTags()
  const { setOpen, setOpenMobile } = useSidebar()
  const [panel, setPanel] = useState<Panel>(pathname === "/profile" || pathname.startsWith("/settings") ? "account" : "stocks")
  const { data: operations } = useQuery({
    queryKey: ["operations", user?.id], enabled: !!user?.is_admin,
    queryFn: () => operationsRequest<OperationsOverview>("/overview"), refetchInterval: 30000,
  })
  const tagLinks = tags.filter(tag => !["error", "dislike"].includes(tag.name)).map(tag => ({
    title: tag.display_name, href: `/tags/${tag.name}`, icon: tagIcons[tag.icon || ""] || Star,
  }))
  const accountLinks: MenuLink[] = [{ title: "프로필", href: "/profile", icon: UserCircle }]
  if (user?.is_admin) {
    accountLinks.push(
      { title: "운영 상태", href: "/settings/operations", icon: Activity,
        badge: (operations?.unacknowledged_alerts || 0) + Number(!!operations?.monitoring_stale) },
      { title: "설정", href: "/settings", icon: Settings },
    )
  }

  function showPanel(next: Panel) {
    setPanel(next)
    setOpen(true)
  }

  const railButton = "size-10! justify-center rounded-lg p-0! [&>svg]:size-5"
  return (
    <Sidebar collapsible="icon" className="overflow-hidden">
      <div className="flex h-full min-h-0">
        <Sidebar collapsible="none" role="navigation" aria-label="공간 탐색" className="w-14 shrink-0 items-center border-r border-sidebar-border py-2">
          <SidebarHeader>
            <SidebarMenuButton asChild tooltip={{ children: "공간 홈", hidden: false }} className={railButton}>
              <Link href="/" aria-label="공간 홈" onClick={() => setOpenMobile(false)}><House /></Link>
            </SidebarMenuButton>
          </SidebarHeader>
          <SidebarContent className="p-2">
            <SidebarMenuButton aria-label="주식 분석" aria-pressed={panel === "stocks"} isActive={panel === "stocks"}
              tooltip={{ children: "주식 분석", hidden: false }} className={railButton} onClick={() => showPanel("stocks")}>
              <ChartNoAxesCombined />
            </SidebarMenuButton>
          </SidebarContent>
          <SidebarFooter>
            <SidebarMenuButton aria-label="내 계정" aria-pressed={panel === "account"} isActive={panel === "account"}
              tooltip={{ children: "내 계정", hidden: false }} className={railButton} onClick={() => showPanel("account")}>
              <UserCircle />
            </SidebarMenuButton>
          </SidebarFooter>
        </Sidebar>

        <Sidebar collapsible="none" role="navigation" aria-label={panel === "stocks" ? "주식 분석 메뉴" : "계정 메뉴"}
          className="min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
          <SidebarHeader className="gap-1 border-b border-sidebar-border px-4 py-4">
            <span className="text-xs text-muted-foreground">Tricalas Space</span>
            <span className="text-lg font-semibold">{panel === "stocks" ? "주식 분석" : "내 계정"}</span>
          </SidebarHeader>
          <SidebarContent>
            {panel === "stocks" ? <>
              <MenuGroup label="분석 도구" links={stockLinks} />
              {tagLinks.length > 0 && <MenuGroup label="내 태그" links={tagLinks} />}
            </> : <MenuGroup label={user?.nickname || "계정"} links={accountLinks} />}
          </SidebarContent>
          {panel === "account" && <SidebarFooter className="border-t">
            <SidebarMenuButton onClick={logout}><LogOut />로그아웃</SidebarMenuButton>
          </SidebarFooter>}
        </Sidebar>
      </div>
    </Sidebar>
  )
}
