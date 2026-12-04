import { Fragment } from 'react'
import type { PreviewItemContext } from '../lib/previewItemContext'

// 部分の区切り。フォルダの中の / と見分けられるよう、前後に空白を置く。
const SEGMENT_SEPARATOR = ' / '

/**
 * ピンのカードと同期プレイヤーのトラックの、ファイル名の下に出す「接続名 / バケット / フォルダ」の 1 行。
 * 同じ名前のファイルが並ぶときは、ほかと違う部分を強調する。
 */
export function PreviewItemContextLine({ context }: { context: PreviewItemContext | undefined }) {
  if (!context || context.segments.length === 0) return null
  return (
    <p className="preview-item-context">
      {context.segments.map((segment, index) => (
        <Fragment key={index}>
          {index > 0 && SEGMENT_SEPARATOR}
          {segment.differs ? <strong>{segment.text}</strong> : segment.text}
        </Fragment>
      ))}
    </p>
  )
}
