import type { Metadata } from "next"
import KnowledgeView from "./knowledge-view"

export const metadata: Metadata = {
  title: "지식그래프 · Tricalas",
  robots: { index: false, follow: false },
}

export default function KnowledgePage() {
  return <KnowledgeView />
}
