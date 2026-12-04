import { translate } from '../../i18n/translate'

// ブラウザのタブ・履歴・ブックマークに出す名前 (document.title)。
//
// どの画面も同じ名前だと、ディレクトリをいくつもタブで開いたときにどれがどこか分からない。
// 今いる場所の名前を先に、広い区分をあとに「samples — audio-datasets | mado S3 Data Catalog」の形で並べる。
// 画面の部品は別々に見出しを持つので、ここでは URL だけから決める (接続の名前のように、
// 読み込まないと分からないものは使わない)。区分の名前は画面のタブと同じ i18n のキーを引く。

/** 製品名。index.html の <title> と同じで、表示言語によらない。 */
export const PRODUCT_NAME = 'mado S3 Data Catalog'

const PLACE_SEPARATOR = ' — '
const PRODUCT_SEPARATOR = ' | '

/** Settings の中の画面。キーは /settings/ より後ろのパスの先頭。 */
const SETTINGS_SECTION_KEYS = {
  account: 'section.account',
  connections: 'section.connections',
  features: 'section.features',
  access: 'section.access',
  about: 'section.about',
} as const

/** Settings > Access の中の画面。キーは /settings/access/ より後ろのパス。 */
const ACCESS_SECTION_KEYS = {
  users: 'section.users',
  tokens: 'section.accessTokens',
  audit: 'section.audit',
} as const

/** Storage の接続の直下で ?view= で開く画面。 */
const STORAGE_VIEW_KEYS = {
  capacity: 'capacityMetricsPage.bucketCapacityMetrics',
  tags: 'storageIndex.searchTags',
} as const

function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}

function pathSegments(pathname: string): string[] {
  return pathname.split('/').filter(Boolean).map(decodeSegment)
}

function hasKey<T extends object>(table: T, key: string | undefined): key is Extract<keyof T, string> {
  return key !== undefined && Object.hasOwn(table, key)
}

/** バケットの中の場所。今いるディレクトリ、バケットの順 (バケットの直下ならバケットだけ)。 */
function bucketPlaces(bucket: string, prefixSegments: string[]): string[] {
  const current = prefixSegments.at(-1)
  return current === undefined ? [bucket] : [current, bucket]
}

/** /storage 以下。segments は 'storage' を除いたもの。 */
function storagePlaces(segments: string[], search: string): string[] {
  const [connectionId, bucketOrEditor, ...rest] = segments
  if (connectionId === undefined || bucketOrEditor === undefined) {
    const view = new URLSearchParams(search).get('view') ?? undefined
    const storage = translate('section.storage')
    return hasKey(STORAGE_VIEW_KEYS, view) ? [translate(STORAGE_VIEW_KEYS[view]), storage] : [storage]
  }
  // README の編集は /storage/<接続>/edit-readme/<バケット>/<ディレクトリ>…。
  if (bucketOrEditor === 'edit-readme' && rest[0] !== undefined) {
    return [translate('common.editReadme'), ...bucketPlaces(rest[0], rest.slice(1))]
  }
  return bucketPlaces(bucketOrEditor, rest)
}

/** /settings 以下。segments は 'settings' を除いたもの。Settings に無いパスは null。 */
function settingsPlaces(segments: string[]): string[] | null {
  const settings = translate('section.settings')
  const [section, subsection, ...rest] = segments
  if (section === undefined) return [settings]
  if (!hasKey(SETTINGS_SECTION_KEYS, section) || rest.length > 0) return null
  const sectionPlaces = [translate(SETTINGS_SECTION_KEYS[section]), settings]
  if (subsection === undefined) return sectionPlaces
  // 接続の追加・編集 (connections/new、connections/<ID>) は Connections の中の画面として扱う。
  if (section === 'connections') return sectionPlaces
  if (section === 'access' && hasKey(ACCESS_SECTION_KEYS, subsection)) {
    return [translate(ACCESS_SECTION_KEYS[subsection]), ...sectionPlaces]
  }
  return null
}

/** 開いている画面の場所の名前。狭い方から並べる。知らないパスは「ページが見つかりません」。 */
function pagePlaces({ pathname, search }: { pathname: string; search: string }): string[] {
  const [area, ...segments] = pathSegments(pathname)
  // / は Storage へ転送するので、転送の前の一瞬も Storage の名前にしておく。
  if (area === undefined || area === 'storage') return storagePlaces(segments, search)
  if (area === 'settings') {
    return settingsPlaces(segments) ?? [translate('notFoundPage.pageNotFound'), translate('section.settings')]
  }
  return [translate('notFoundPage.pageNotFound')]
}

/** URL の場所から document.title の文字列を作る。 */
export function documentTitle(location: { pathname: string; search: string }): string {
  return `${pagePlaces(location).join(PLACE_SEPARATOR)}${PRODUCT_SEPARATOR}${PRODUCT_NAME}`
}
