import { AppSidebar } from "./space-dashboard/app-sidebar"
import { SiteHeader } from "./space-dashboard/site-header"
import { SidebarInset, SidebarProvider } from "./ui/sidebar"
import DataStatusBanner from "./DataStatusBanner"

export default function AppLayout({ children, title }: { children: React.ReactNode; title?: string }) {
  return (
    <SidebarProvider style={{ "--sidebar-width": "18rem", "--sidebar-width-icon": "3.5rem" } as React.CSSProperties}>
      <AppSidebar />
      <SidebarInset className="min-w-0">
        <SiteHeader title={title} />
        <DataStatusBanner />
        {children}
      </SidebarInset>
    </SidebarProvider>
  )
}
