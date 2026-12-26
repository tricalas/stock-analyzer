"use client"

import { useQuery } from "@tanstack/react-query"
import {
  Activity, AlertCircle, Database, Eye, EyeOff, RefreshCw, Tag, Users, ShoppingCart, Star, ThumbsDown,
  ThumbsUp, Trash2, TrendingUp, type LucideIcon,
} from "lucide-react"
import { useAuth } from "@/contexts/AuthContext"
import { useTags } from "@/contexts/TagContext"
import { operationsRequest, type OperationsOverview } from "@/lib/operations"
import { navigationTags } from "@/lib/tag-navigation"
import { SpaceSidebar, type MenuLink } from "./space-sidebar"

const tagIcons: Record<string, LucideIcon> = { Star, ThumbsDown, ShoppingCart, ThumbsUp, Eye, TrendingUp, AlertCircle, Trash2 }

export function AppSidebar() {
  const { user } = useAuth()
  const { tags } = useTags()
  const { data: operations } = useQuery({
    queryKey: ["operations", user?.id], enabled: !!user?.is_admin,
    queryFn: () => operationsRequest<OperationsOverview>("/overview"), refetchInterval: 30000,
  })
  const tagLinks = navigationTags(tags).map(tag => ({
    title: tag.display_name, href: `/tags/${encodeURIComponent(tag.name)}`, icon: tagIcons[tag.icon || ""] || Star,
  }))
  const adminLinks: MenuLink[] = []
  if (user?.is_admin) {
    adminLinks.push(
      { title: "운영 상태", href: "/settings/operations", icon: Activity,
        badge: (operations?.unacknowledged_alerts || 0) + Number(!!operations?.monitoring_stale) },
      { title: "시그널 분석", href: "/settings/signals", icon: TrendingUp },
      { title: "종목 수집", href: "/settings/crawl", icon: RefreshCw },
      { title: "히스토리 수집", href: "/settings/data", icon: Database },
      { title: "데이터 없는 종목", href: "/settings/no-history", icon: Trash2 },
      { title: "태그 관리", href: "/settings/tags", icon: Tag },
      { title: "사용자 관리", href: "/settings/users", icon: Users },
      { title: "에러·제외 태그", href: "/settings/hidden-tags", icon: EyeOff },
    )
  }

  return <SpaceSidebar adminLinks={adminLinks} tagLinks={tagLinks} />
}
