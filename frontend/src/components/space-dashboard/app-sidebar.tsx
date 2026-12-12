"use client"

import Link from "next/link"
import { ChartArea, ChartNoAxesCombined, FolderOpen, LayoutDashboard, Orbit } from "lucide-react"
import {
  Sidebar, SidebarContent, SidebarGroup, SidebarGroupLabel, SidebarHeader,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar,
} from "@/components/ui/sidebar"

const sections = [
  { title: "대시보드", href: "#top", icon: LayoutDashboard },
  { title: "방문자 추이", href: "#visitors", icon: ChartArea },
]

export function AppSidebar(props: React.ComponentProps<typeof Sidebar>) {
  const { setOpenMobile } = useSidebar()
  const closeMenu = () => setOpenMobile(false)

  return (
    <Sidebar collapsible="offcanvas" {...props}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild size="lg">
              <Link href="/" onClick={closeMenu}>
                <Orbit className="size-5!" />
                <span className="text-lg font-semibold tracking-tight">Tricalas Space</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <nav aria-label="공간 탐색">
          <SidebarGroup>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton asChild className="mb-2 bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground">
                  <a href="#collection" onClick={closeMenu}><FolderOpen />컬렉션 둘러보기</a>
                </SidebarMenuButton>
              </SidebarMenuItem>
              {sections.map(({ title, href, icon: Icon }) => (
                <SidebarMenuItem key={href}>
                  <SidebarMenuButton asChild>
                    <a href={href} onClick={closeMenu}><Icon />{title}</a>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroup>
          <SidebarGroup>
            <SidebarGroupLabel>관심사</SidebarGroupLabel>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton asChild>
                  <Link href="/stocks" prefetch={false} onClick={closeMenu}><ChartNoAxesCombined />주식 분석</Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroup>
        </nav>
      </SidebarContent>
    </Sidebar>
  )
}
