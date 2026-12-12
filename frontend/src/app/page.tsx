import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { AppSidebar } from "@/components/space-dashboard/app-sidebar"
import { interests } from "@/components/space-dashboard/interests"
import { SiteHeader } from "@/components/space-dashboard/site-header"
import { Card, CardDescription, CardHeader } from "@/components/ui/card"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"

export default function Page() {
  return (
    <SidebarProvider
      style={{
        "--sidebar-width": "calc(var(--spacing) * 72)",
        "--header-height": "calc(var(--spacing) * 12)",
      } as React.CSSProperties}
    >
      <AppSidebar variant="inset" />
      <SidebarInset className="min-w-0">
        <SiteHeader />
        <section id="collection" aria-labelledby="interests-title" className="p-5 md:p-8">
          <h1 id="interests-title" className="mb-6 text-3xl font-semibold tracking-tight">내 관심사</h1>
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {interests.map(({ title, href, description, icon: Icon }) => (
              <li key={href}>
                <Link href={href} prefetch={false}
                  className="group block h-full rounded-xl outline-offset-4 focus-visible:outline-2 focus-visible:outline-ring">
                  <Card className="h-full gap-5 bg-gradient-to-t from-primary/5 to-card shadow-xs transition-colors group-hover:border-primary/40">
                    <div className="flex items-center justify-between px-6">
                      <span className="flex size-10 items-center justify-center rounded-lg border bg-card">
                        <Icon className="size-5" aria-hidden="true" />
                      </span>
                      <ArrowRight className="size-5 text-muted-foreground group-hover:text-foreground" aria-hidden="true" />
                    </div>
                    <CardHeader>
                      <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
                      <CardDescription className="text-base leading-relaxed">{description}</CardDescription>
                    </CardHeader>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </SidebarInset>
    </SidebarProvider>
  )
}
