import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { useLocale } from '../../i18n/useLocale'
import { useConnectionNames } from '../../lib/useConnectionNames'
import { connectionIdInPath, documentTitle } from './documentTitle'

/** 今の URL から作ったタブの名前を document.title に入れる。画面を移ったときと、表示言語を替えたときに付け直す。 */
export function useDocumentTitle(): void {
  const { locale } = useLocale()
  const { pathname, search } = useLocation()
  const connectionId = connectionIdInPath(pathname)
  // 接続の名前は URL に無いので、接続の一覧から引く。接続を含まない画面では読まず、そこから戻るたびに読み直す。
  // 接続の名前を変えて保存すると Connections の一覧へ戻るので、次に開いたときは新しい名前になる。
  const connectionNames = useConnectionNames(connectionId !== null)
  const connectionName = connectionId === null ? undefined : connectionNames?.get(connectionId)
  useEffect(() => {
    document.title = documentTitle({ pathname, search, connectionName })
  }, [pathname, search, connectionName, locale])
}
