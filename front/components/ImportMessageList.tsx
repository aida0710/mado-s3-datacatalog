import { localizeMessage } from '../i18n/localizeMessage'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

// 最初から見せる件数。残りは「ほか n 件」を開くと見える。
const VISIBLE_MESSAGE_COUNT = 3

/** 同じ文が並ぶこともあるので、key は位置で付ける。 */
function MessageItems({ messages, offset }: { messages: string[]; offset: number }) {
  return (
    <ul className="import-message-list">
      {messages.map((message, index) => <li key={offset + index}>{message}</li>)}
    </ul>
  )
}

/**
 * 取り込めないもの・取り込みに失敗したものの理由 (「名前: 理由」) を 1 件ずつ並べる。
 * 取り込む前のダイアログと取り込んだ結果の知らせで、同じ形で出す。多いときは残りを畳み、黙って省かない。
 */
export function ImportMessageList({ messages }: { messages: string[] }) {
  useLocale()
  const localized = messages.map(message => localizeMessage(message))
  const hidden = localized.slice(VISIBLE_MESSAGE_COUNT)
  return (
    <>
      <MessageItems messages={localized.slice(0, VISIBLE_MESSAGE_COUNT)} offset={0} />
      {hidden.length > 0 && (
        <details className="import-message-list__more">
          <summary>{translate('importMessageList.andMore', { value0: hidden.length })}</summary>
          <MessageItems messages={hidden} offset={VISIBLE_MESSAGE_COUNT} />
        </details>
      )}
    </>
  )
}
