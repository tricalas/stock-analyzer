import { AppSidebar } from "@/components/space-dashboard/app-sidebar"
import { ChartAreaInteractive } from "@/components/space-dashboard/chart-area-interactive"
import { DataTable } from "@/components/space-dashboard/data-table"
import { SectionCards } from "@/components/space-dashboard/section-cards"
import { SiteHeader } from "@/components/space-dashboard/site-header"
import {
  SidebarInset,
  SidebarProvider,
} from "@/components/ui/sidebar"


export default function Page() {
  return (
    <SidebarProvider
      id="top"
      style={
        {
          "--sidebar-width": "calc(var(--spacing) * 72)",
          "--header-height": "calc(var(--spacing) * 12)",
        } as React.CSSProperties
      }
    >
      <AppSidebar variant="inset" />
      <SidebarInset className="min-w-0">
        <SiteHeader />
        <div className="flex flex-1 flex-col">
          <div className="@container/main flex flex-1 flex-col gap-2">
            <div className="flex flex-col gap-4 py-4 md:gap-6 md:py-6">
              <section id="overview" aria-label="템플릿 예시 지표"><SectionCards /></section>
              <div id="visitors" className="px-4 lg:px-6">
                <ChartAreaInteractive />
              </div>
              <DataTable />
            </div>
          </div>
        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}
