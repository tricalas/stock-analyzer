import { AppSidebar } from "./space-dashboard/app-sidebar"
import { SidebarInset, SidebarProvider } from "./ui/sidebar"
import DataStatusBanner from "./DataStatusBanner"
import SearchBar from "./SearchBar"

export default function AppLayout({ children, publicView = false, fullWidth = false, market }: {
  children: React.ReactNode; publicView?: boolean; fullWidth?: boolean; market?: 'US' | 'KR';
}) {
  return (
    <SidebarProvider style={{ "--sidebar-width": "18rem", "--sidebar-width-icon": "3.5rem" } as React.CSSProperties}>
      <AppSidebar />
      <SidebarInset className="min-w-0">
        <header className="sticky top-0 z-[9] flex justify-center border-b bg-background/95 py-3 pl-5 pr-3 backdrop-blur sm:px-6">
          <SearchBar />
        </header>
        {publicView ? children : (
          <div className={fullWidth ? "space-page max-w-none px-2 pt-4 sm:px-6" : "space-page pt-4"}>
            <DataStatusBanner market={market} />
            {children}
          </div>
        )}
      </SidebarInset>
    </SidebarProvider>
  )
}
