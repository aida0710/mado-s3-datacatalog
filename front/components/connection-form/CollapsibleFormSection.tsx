import type { ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'

interface Props {
  /** 見出しの id。節の中の fieldset は aria-labelledby でこの見出しを名前にする。 */
  headingId: string
  title: string
  /** 閉じている間も見出しの下に出す、今の設定の要約。開かなくても何が入っているかが分かるように。 */
  summary: string
  children: ReactNode
}

/**
 * ふだん触らない設定の節。最初は閉じておき、見出しを押すと開く。
 * 開閉は <details> に任せる (React の状態にしない)。入力の誤りの欄へ移るとき、その場で開いてからフォーカスできるように。
 */
export function CollapsibleFormSection({ headingId, title, summary, children }: Props) {
  const summaryTextId = `${headingId}-summary`
  return (
    <details className="form-section-details">
      {/* 押す部品の名前は見出しだけにし、要約は説明として読み上げる (名前が長くなりすぎないように)。 */}
      <summary aria-labelledby={headingId} aria-describedby={summaryTextId}>
        <ChevronRight size={16} aria-hidden="true" className="form-section-details__chevron" />
        <h3 id={headingId} className="form-section-details__title">{title}</h3>
        <small id={summaryTextId} className="form-section-details__summary">{summary}</small>
      </summary>
      <div className="form-section-details__body">{children}</div>
    </details>
  )
}
