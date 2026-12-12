import { ChartNoAxesCombined, LayoutDashboard, Target } from "lucide-react"

import { stockTools } from "./stock-tools"

export const interests = [
  {
    title: "주식 분석",
    href: "/stocks/dashboard",
    description: "종목별 가격 차트와 매매 시그널을 살펴보세요.",
    icon: ChartNoAxesCombined,
    menuLabel: "분석 도구",
    menu: [
      { title: "주식 대시보드", href: "/stocks/dashboard", icon: LayoutDashboard },
      ...stockTools,
      { title: "90일 이동평균", href: "/ma90", icon: Target },
      { title: "200/90일 이동평균", href: "/ma200", icon: Target },
    ],
  },
]
