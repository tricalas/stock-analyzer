import ThemeToggle from "@/components/ThemeToggle"
import { Separator } from "@/components/ui/separator"
import { SidebarTrigger } from "@/components/ui/sidebar"

export function SiteHeader() {
  return (
    <header className="flex h-(--header-height) shrink-0 items-center gap-2 border-b px-4 lg:px-6">
      <SidebarTrigger className="-ml-1" />
      <Separator orientation="vertical" className="mx-2 data-[orientation=vertical]:h-4" />
      <span className="text-base font-medium"><span className="md:hidden">Tricalas Space · </span>홈</span>
      <div className="ml-auto"><ThemeToggle /></div>
    </header>
  )
}
