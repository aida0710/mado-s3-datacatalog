import { Link, useLocation, useNavigate } from 'react-router-dom'
import { decodePathForDisplay } from '../lib/route'
import { TranslatedMessage } from '../i18n/TranslatedMessage'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'
import '../styles/notFound.css'

/**
 * 存在しない URL を開いたときの画面。古いリンクや打ち間違いで来た人が次に進めるよう、
 * 開こうとしたパスと、戻る先のボタンを出す。案内の枠 (.empty-state の見出しとボタン) は、
 * 存在しない接続の画面 (StoragePage) にそろえる。
 *
 * Settings の中 (SettingsPage・AdminPage の Routes) でも使う。そのときは Settings の見出し (h1) とタブの
 * 下に出るので、見出しは h2 にし、戻る先も Settings のトップにする。それ以外ではページの見出しが無いので、
 * この見出しを h1 にする。呼び出し側は場所を渡さないので、URL で見分ける。
 */
export default function NotFoundPage() {
  useLocale()
  const location = useLocation()
  const navigate = useNavigate()
  const isInSettings = location.pathname === '/settings' || location.pathname.startsWith('/settings/')
  // URL を直に開いたとき (履歴の最初) は、戻る先がこのアプリの外になるので「戻る」を出さない。
  const hasPreviousPage = location.key !== 'default'
  const Heading = isInSettings ? 'h2' : 'h1'

  return (
    <div className="empty-state">
      <Heading>{translate('notFoundPage.pageNotFound')}</Heading>
      <p>
        <TranslatedMessage
          message="notFoundPage.noPageAtPath"
          values={{ value0: <code className="not-found-path">{decodePathForDisplay(location.pathname + location.search)}</code> }}
        />
      </p>
      <div className="not-found-actions">
        <Link className="button primary" to={isInSettings ? '/settings' : '/storage'}>
          {translate(isInSettings ? 'notFoundPage.goToSettingsTop' : 'notFoundPage.goToStorageTop')}
        </Link>
        {hasPreviousPage && (
          <button type="button" className="button" onClick={() => navigate(-1)}>
            {translate('notFoundPage.goBack')}
          </button>
        )}
      </div>
    </div>
  )
}
