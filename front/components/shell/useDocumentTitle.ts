import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { useLocale } from '../../i18n/useLocale'
import { documentTitle } from './documentTitle'

/** 今の URL から作ったタブの名前を document.title に入れる。画面を移ったときと、表示言語を替えたときに付け直す。 */
export function useDocumentTitle(): void {
  const { locale } = useLocale()
  const { pathname, search } = useLocation()
  useEffect(() => {
    document.title = documentTitle({ pathname, search })
  }, [pathname, search, locale])
}
