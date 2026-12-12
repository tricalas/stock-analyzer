import { SpaceSidebar } from "./space-dashboard/space-sidebar"
import { AppSidebar } from "./space-dashboard/app-sidebar"
import { SiteHeader } from "./space-dashboard/site-header"
import { SidebarInset, SidebarProvider } from "./ui/sidebar"
import DataStatusBanner from "./DataStatusBanner"

export default function AppLayout({ children, title, publicView = false }: { children: React.ReactNode; title?: string; publicView?: boolean }) {
  return (
    <SidebarProvider style={{ "--sidebar-width": "18rem", "--sidebar-width-icon": "3.5rem" } as React.CSSProperties}>
      {publicView ? <SpaceSidebar /> : <AppSidebar />}
      <SidebarInset className="min-w-0 pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0">
        <SiteHeader title={title} />
        {!publicView && <DataStatusBanner />}
        {children}
      </SidebarInset>
    </SidebarProvider>
  )
}
