import Link from "next/link"
import { ArrowUpRight, Orbit } from "lucide-react"
import ThemeToggle from "@/components/ThemeToggle"
import { interests } from "@/components/space-dashboard/interests"

export default function Home() {
  return (
    <main className="min-h-svh bg-background text-foreground">
      <div className="mx-auto max-w-6xl px-6 sm:px-10">
        <header className="flex h-16 items-center justify-between border-b">
          <Orbit className="size-6" aria-hidden="true" />
          <ThemeToggle />
        </header>
        <section aria-labelledby="space-title" className="relative isolate overflow-hidden border-b py-14 sm:py-20">
          <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 -z-10 w-2/5 opacity-35 [background-image:radial-gradient(var(--muted-foreground)_1px,transparent_1px)] [background-size:12px_12px] [mask-image:linear-gradient(to_right,transparent,black)]" />
          <h1 id="space-title" className="text-5xl font-semibold tracking-tighter sm:text-7xl">Tricalas Space</h1>
        </section>
        <section id="collection" aria-labelledby="interests-title" className="py-8 sm:py-10">
          <h2 id="interests-title" className="mb-5 text-2xl font-semibold tracking-tight">내 관심사</h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {interests.map(({ title, href, description, icon: Icon }) => (
              <li key={href}>
                <Link href={href} prefetch={false}
                  className="group block h-full rounded-xl border bg-card p-6 shadow-xs outline-offset-4 transition-colors hover:border-primary/40 focus-visible:outline-2 focus-visible:outline-ring">
                  <div className="mb-6 flex items-center justify-between">
                    <span className="grid size-11 place-items-center rounded-lg bg-muted">
                      <Icon className="size-5" aria-hidden="true" />
                    </span>
                    <ArrowUpRight className="size-5 text-muted-foreground group-hover:text-foreground" aria-hidden="true" />
                  </div>
                  <h3 className="text-xl font-semibold">{title}</h3>
                  <p className="mt-2 leading-relaxed text-muted-foreground">{description}</p>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  )
}
