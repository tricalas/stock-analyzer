"use client"

import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { useAuth } from "@/contexts/AuthContext"
import { stockApi } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardHeader } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

const currency = new Intl.NumberFormat("ko-KR", { style: "currency", currency: "USD" })
const percent = new Intl.NumberFormat("ko-KR", { signDisplay: "exceptZero", maximumFractionDigits: 2 })

export function StockOverview() {
  const { user } = useAuth()
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ["stock-dashboard", user?.user_token, "US"],
    enabled: !!user,
    queryFn: () => stockApi.getStocks({ market: "US", order_by: "market_cap", order_dir: "desc", limit: 5 }),
  })

  return (
    <Card>
      <CardHeader>
        <h2 className="text-lg font-semibold">미국 시가총액 상위 종목</h2>
        <CardAction><Button size="sm" variant="outline" asChild><Link href="/stocks">전체 종목</Link></Button></CardAction>
      </CardHeader>
      <CardContent>
        {isPending ? <p role="status">종목을 불러오는 중입니다.</p> : isError ? (
          <div role="status" className="flex items-center gap-3">종목을 불러오지 못했습니다.
            <Button variant="outline" size="sm" onClick={() => refetch()}>다시 시도</Button>
          </div>
        ) : data?.stocks.length ? (
          <Table aria-label="미국 시가총액 상위 종목">
            <TableHeader><TableRow>
              <TableHead>종목</TableHead><TableHead className="text-right">현재가</TableHead><TableHead className="text-right">등락률</TableHead>
            </TableRow></TableHeader>
            <TableBody>{data.stocks.map((stock) => {
              const price = stock.current_price ?? stock.latest_price
              const change = stock.change_percent ?? stock.latest_change_percent
              return (
                <TableRow key={stock.id}>
                  <TableCell className="whitespace-normal"><span className="font-medium">{stock.name}</span><span className="block text-muted-foreground">{stock.symbol}</span></TableCell>
                  <TableCell className="text-right tabular-nums">{price == null ? "—" : currency.format(price)}</TableCell>
                  <TableCell className="text-right tabular-nums">{change == null ? "—" : percent.format(change) + "%"}</TableCell>
                </TableRow>
              )
            })}</TableBody>
          </Table>
        ) : <p className="text-muted-foreground">표시할 종목이 없습니다.</p>}
      </CardContent>
    </Card>
  )
}
