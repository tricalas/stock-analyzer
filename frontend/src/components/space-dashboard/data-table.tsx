"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { ArrowUpRight, ChevronLeft, ChevronRight } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import documents from "./sample-documents.json"

const collection = [
  { title: "주식 분석", description: "종목, 가격 차트와 시그널을 살펴보는 도구", href: "/stocks", type: "분석 도구" },
]
const pageSize = 10

export function DataTable() {
  const [tab, setTab] = useState("collection")
  useEffect(() => {
    function syncTab() {
      if (location.hash === "#collection") setTab("collection")
      if (location.hash === "#documents") setTab("documents")
    }
    syncTab()
    window.addEventListener("hashchange", syncTab)
    return () => window.removeEventListener("hashchange", syncTab)
  }, [])

  function selectTab(value: string) {
    setTab(value)
    window.history.replaceState(window.history.state, "", "#" + value)
  }

  const [query, setQuery] = useState("")
  const [page, setPage] = useState(0)
  const matches = documents.filter((row) => row.header.toLowerCase().includes(query.trim().toLowerCase()))
  const pages = Math.max(1, Math.ceil(matches.length / pageSize))

  return (
    <section id="collection" aria-label="컬렉션과 예시 문서" className="min-w-0 px-4 lg:px-6">
      <Tabs value={tab} onValueChange={selectTab} className="gap-4">
        <TabsList aria-label="콘텐츠 목록">
          <TabsTrigger value="collection">컬렉션</TabsTrigger>
          <TabsTrigger value="documents">예시 문서</TabsTrigger>
        </TabsList>
        <TabsContent value="collection">
          <div className="overflow-hidden rounded-lg border">
            <Table aria-label="컬렉션">
              <TableHeader className="bg-muted"><TableRow>
                <TableHead>이름</TableHead><TableHead>유형</TableHead>
                <TableHead className="hidden md:table-cell">설명</TableHead>
              </TableRow></TableHeader>
              <TableBody>{collection.map((entry) => (
                <TableRow key={entry.href}>
                  <TableCell>
                    <Link href={entry.href} prefetch={false} className="inline-flex items-center gap-2 py-1 text-base font-medium hover:underline">
                      {entry.title}<ArrowUpRight aria-hidden="true" className="size-4" />
                    </Link>
                  </TableCell>
                  <TableCell><Badge variant="outline">{entry.type}</Badge></TableCell>
                  <TableCell className="hidden text-muted-foreground md:table-cell">{entry.description}</TableCell>
                </TableRow>
              ))}</TableBody>
            </Table>
          </div>
        </TabsContent>
        <TabsContent value="documents" className="min-w-0 space-y-3">
          <Input aria-label="예시 문서 제목 검색" placeholder="문서 제목 검색" value={query}
            onChange={(event) => { setQuery(event.target.value); setPage(0) }} className="max-w-xs" />
          <div className="overflow-hidden rounded-lg border">
            <Table aria-label="예시 문서">
              <TableHeader className="bg-muted"><TableRow>
                <TableHead>제목</TableHead><TableHead>유형</TableHead><TableHead>상태</TableHead><TableHead>담당자</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {matches.slice(page * pageSize, (page + 1) * pageSize).map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="font-medium">{row.header}</TableCell>
                    <TableCell>{row.type}</TableCell>
                    <TableCell><Badge variant="outline">{row.status === "Done" ? "완료" : "진행 중"}</Badge></TableCell>
                    <TableCell>{row.reviewer === "Assign reviewer" ? "미지정" : row.reviewer}</TableCell>
                  </TableRow>
                ))}
                {matches.length === 0 && <TableRow><TableCell colSpan={4} className="py-8 text-center">검색 결과가 없습니다.</TableCell></TableRow>}
              </TableBody>
            </Table>
          </div>
          <div className="flex items-center justify-end gap-2">
            <span aria-live="polite" className="mr-2 text-sm text-muted-foreground">{page + 1} / {pages} 페이지</span>
            <Button variant="outline" size="icon" aria-label="이전 페이지" disabled={page === 0} onClick={() => setPage(page - 1)}><ChevronLeft /></Button>
            <Button variant="outline" size="icon" aria-label="다음 페이지" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}><ChevronRight /></Button>
          </div>
        </TabsContent>
      </Tabs>
    </section>
  )
}
