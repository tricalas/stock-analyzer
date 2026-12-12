import type { Metadata } from "next"
import Link from "next/link"
import { ArrowUpRight } from "lucide-react"
import { AppSidebar } from "@/components/space-dashboard/app-sidebar"
import { SiteHeader } from "@/components/space-dashboard/site-header"
import { stockTools } from "@/components/space-dashboard/stock-tools"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import DataStatusBanner from "@/components/DataStatusBanner"
import { StockOverview } from "./stock-overview"

export const metadata: Metadata = { title: "주식 분석 대시보드 · Tricalas Space" }

export default function StockDashboard() {
  return (
    <SidebarProvider style={{
      "--sidebar-width": "calc(var(--spacing) * 72)",
      "--header-height": "calc(var(--spacing) * 12)",
    } as React.CSSProperties}>
      <AppSidebar variant="inset" />
      <SidebarInset className="min-w-0">
        <SiteHeader />
        <DataStatusBanner />
        <div className="space-y-6 p-4 sm:p-6">
          <nav aria-label="분석 도구 바로가기" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {stockTools.map(({ title, href, icon: Icon }) => (
              <Link key={href} href={href} prefetch={false}
                className="flex items-center gap-3 rounded-xl border bg-gradient-to-t from-muted/50 to-card p-5 font-medium shadow-xs hover:border-primary/40">
                <Icon aria-hidden="true" className="size-5" />{title}
                <ArrowUpRight aria-hidden="true" className="ml-auto size-4 text-muted-foreground" />
              </Link>
            ))}
          </nav>
          <StockOverview />
        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}
