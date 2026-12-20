import { AppSidebar } from "./space-dashboard/app-sidebar"
import { SidebarInset, SidebarProvider } from "./ui/sidebar"
import DataStatusBanner from "./DataStatusBanner"

export default function AppLayout({ children, publicView = false, fullWidth = false, market }: {
  children: React.ReactNode; publicView?: boolean; fullWidth?: boolean; market?: 'US' | 'KR';
}) {
  return (
    <SidebarProvider style={{ "--sidebar-width": "18rem", "--sidebar-width-icon": "3.5rem" } as React.CSSProperties}>
      <AppSidebar />
      <SidebarInset className="min-w-0">
        {publicView ? children : (
          <div className={fullWidth ? "space-page max-w-none px-2 sm:px-6" : "space-page"}>
            <DataStatusBanner market={market} />
            {children}
          </div>
        )}
      </SidebarInset>
    </SidebarProvider>
  )
}
