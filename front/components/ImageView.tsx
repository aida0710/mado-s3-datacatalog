import { useEffect, useState, type DialogHTMLAttributes, type ReactNode } from 'react'
import { Dialog } from '@mado/design-system/react'
import { basename, fmtSize } from '../lib/format'
import { useImageObjectUrl } from '../lib/useImageObjectUrl'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

interface Props {
  /** 画像の本文の URL (api.imageUrl か、maxBytes を付けない api.tarEntryUrl)。 */
  src: string
  /** 代替テキストと、原寸のダイアログの見出しに使うパス。 */
  name: string
  /** 帯の右端に足す操作 (tar のエントリのピン留めなど)。対象が無いときは出さない。 */
  actions?: ReactNode
  /** 対象が無い (404) と分かったときに呼ぶ。ドロワーは帯のピン留めとダウンロードを引っ込める。 */
  onMissing?: () => void
}

// React は、ネイティブでは泡立たない cancel (Esc) も、React の木の上の onCancel へ伝える。tar のエントリの
// モーダル (これもダイアログ) の中で原寸を開いたとき、Esc 1 回でモーダルまで閉じないよう、原寸の外へ出さない。
// @types/react は onCancel を <dialog> にだけ置いているので、囲む要素へは props を広げて渡す。
const keepCancelInside: Pick<DialogHTMLAttributes<HTMLElement>, 'onCancel'> = {
  onCancel: event => event.stopPropagation(),
}

/**
 * 画像のプレビュー。帯に解像度と大きさを出し、画像を押すと原寸で見るダイアログを開く。
 * ドロワーの幅に縮めた画像だけでは細部を確かめられないため。
 */
export function ImageView({ src, name, actions, onMissing }: Props) {
  useLocale()
  const image = useImageObjectUrl(src)
  const missing = image.status === 'error' && image.notFound
  useEffect(() => {
    if (missing) onMissing?.()
  }, [missing, onMissing])
  // どの blob の寸法かと一緒に持ち、別の画像に変わった直後に前の寸法を出さない。
  const [dimensions, setDimensions] = useState<{ objectUrl: string; width: number; height: number } | null>(null)
  const [showsActualSize, setShowsActualSize] = useState(false)

  if (image.status === 'error') {
    return (
      <>
        {!image.notFound && actions != null && <ImageToolbar actions={actions} />}
        <p className="notice error">{image.message}</p>
      </>
    )
  }
  if (image.status === 'loading') {
    return (
      <>
        {actions != null && <ImageToolbar actions={actions} />}
        <p className="muted">{translate('common.loading')}</p>
      </>
    )
  }

  const shownDimensions = dimensions?.objectUrl === image.objectUrl ? dimensions : null
  const info = [
    shownDimensions && `${shownDimensions.width}×${shownDimensions.height}`,
    fmtSize(image.bytes),
  ].filter(Boolean).join(' · ')

  return (
    <>
      <ImageToolbar info={info} actions={actions} />
      <button
        type="button"
        className="preview-image-button"
        onClick={() => setShowsActualSize(true)}
        aria-label={translate('imageView.showActualSize', { value0: basename(name) })}
        title={translate('imageView.showActualSize', { value0: basename(name) })}
      >
        <img
          className="preview-image"
          src={image.objectUrl}
          alt={name}
          onLoad={event => setDimensions({
            objectUrl: image.objectUrl,
            width: event.currentTarget.naturalWidth,
            height: event.currentTarget.naturalHeight,
          })}
        />
      </button>
      {showsActualSize && (
        <div className="image-actual-size-boundary" {...keepCancelInside}>
          <Dialog
            title={basename(name)}
            subtitle={info}
            onClose={() => setShowsActualSize(false)}
            closeLabel={translate('common.close')}
            className="image-actual-size-dialog"
            // 見るだけのダイアログなので、背景のクリックでも閉じる。
            closesOnBackdropClick
          >
            <div className="image-actual-size">
              <img src={image.objectUrl} alt={name} />
            </div>
          </Dialog>
        </div>
      )}
    </>
  )
}

function ImageToolbar({ info, actions }: { info?: string; actions?: ReactNode }) {
  return (
    <div className="preview-toolbar">
      {info != null && <span className="preview-info muted mono">{info}</span>}
      {actions != null && <div className="preview-actions">{actions}</div>}
    </div>
  )
}
