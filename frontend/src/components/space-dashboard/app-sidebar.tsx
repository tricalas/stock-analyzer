"use client"

import { useQuery } from "@tanstack/react-query"
import {
  Activity, AlertCircle, Eye, Settings, ShoppingCart, Star, ThumbsDown,
  ThumbsUp, Trash2, TrendingUp, UserCircle, type LucideIcon,
} from "lucide-react"
import { useAuth } from "@/contexts/AuthContext"
import { useTags } from "@/contexts/TagContext"
import { operationsRequest, type OperationsOverview } from "@/lib/operations"
import { SpaceSidebar, type MenuLink } from "./space-sidebar"

const tagIcons: Record<string, LucideIcon> = { Star, ThumbsDown, ShoppingCart, ThumbsUp, Eye, TrendingUp, AlertCircle, Trash2 }

export function AppSidebar() {
  const { user, logout } = useAuth()
  const { tags } = useTags()
  const { data: operations } = useQuery({
    queryKey: ["operations", user?.id], enabled: !!user?.is_admin,
    queryFn: () => operationsRequest<OperationsOverview>("/overview"), refetchInterval: 30000,
  })
  const tagLinks = tags.filter(tag => !["error", "dislike"].includes(tag.name)).map(tag => ({
    title: tag.display_name, href: `/tags/${tag.name}`, icon: tagIcons[tag.icon || ""] || Star,
  }))
  const accountLinks: MenuLink[] = [{ title: "프로필", href: "/profile", icon: UserCircle }]
  if (user?.is_admin) {
    accountLinks.push(
      { title: "운영 상태", href: "/settings/operations", icon: Activity,
        badge: (operations?.unacknowledged_alerts || 0) + Number(!!operations?.monitoring_stale) },
      { title: "설정", href: "/settings", icon: Settings },
    )
  }

  return <SpaceSidebar account={{ name: user?.nickname || "계정", links: accountLinks, logout }} tagLinks={tagLinks} />
}
