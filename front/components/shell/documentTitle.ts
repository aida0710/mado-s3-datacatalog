import { translate } from '../../i18n/translate'

// ブラウザのタブ・履歴・ブックマークに出す名前 (document.title)。
//
// どの画面も同じ名前だと、ディレクトリをいくつもタブで開いたときにどれがどこか分からない。
// 今いる場所の名前を先に、広い区分をあとに「samples — audio-datasets — Research storage | mado S3 Data Catalog」の
// 形で並べる。同じバケットを持つ接続が2つあっても見分けられるように、接続の名前も入れる。
// 場所は URL から決める。接続の名前だけは URL に無い (ID しか無い) ので、呼ぶ側が接続の一覧から引いて渡す。
// 引けるまでは名前を省き、ID は出さない (人には読めないため)。区分の名前は画面のタブと同じ i18n のキーを引く。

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

/** 接続の追加の画面のパス (/settings/connections/new)。ほかの値は接続の ID。 */
const NEW_CONNECTION_SEGMENT = 'new'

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

/** 場所の名前の並び。分からない名前 (引けていない接続の名前) は並べない。 */
function knownPlaces(...places: Array<string | undefined>): string[] {
  return places.filter(place => place !== undefined)
}

/** バケットの中の場所。今いるディレクトリ、バケットの順 (バケットの直下ならバケットだけ)。 */
function bucketPlaces(bucket: string, prefixSegments: string[]): string[] {
  return knownPlaces(prefixSegments.at(-1), bucket)
}

/**
 * ?preview= (バケットの中のキー) か &entry= (tar の中のパス。./a/b.wav など) のファイルの名前。
 * どちらもパスなので、最後の区切りより後ろだけを出す。
 */
function fileNameInQuery(query: URLSearchParams, name: 'preview' | 'entry'): string | undefined {
  return query.get(name)?.split('/').filter(Boolean).at(-1)
}

/** /storage 以下。segments は 'storage' を除いたもの。 */
function storagePlaces(segments: string[], search: string, connectionName: string | undefined): string[] {
  const [connectionId, bucketOrEditor, ...rest] = segments
  const query = new URLSearchParams(search)
  if (connectionId === undefined || bucketOrEditor === undefined) {
    const view = query.get('view') ?? undefined
    const viewName = hasKey(STORAGE_VIEW_KEYS, view) ? translate(STORAGE_VIEW_KEYS[view]) : undefined
    return knownPlaces(viewName, connectionName, translate('section.storage'))
  }
  // README の編集は /storage/<接続>/edit-readme/<バケット>/<ディレクトリ>…。
  if (bucketOrEditor === 'edit-readme' && rest[0] !== undefined) {
    return [translate('common.editReadme'), ...bucketPlaces(rest[0], rest.slice(1)), ...knownPlaces(connectionName)]
  }
  // プレビューを開いているときは、見ているファイルの名前を先に出す。tar の中のファイルをモーダルで開いていれば、
  // そのファイルの名前をさらに先に出す (tar の名前のままだと、どのファイルを見ているタブか分からない)。
  const previewName = fileNameInQuery(query, 'preview')
  const entryName = previewName === undefined ? undefined : fileNameInQuery(query, 'entry')
  return [...knownPlaces(entryName, previewName), ...bucketPlaces(bucketOrEditor, rest), ...knownPlaces(connectionName)]
}

/** /settings 以下。segments は 'settings' を除いたもの。Settings に無いパスは null。 */
function settingsPlaces(segments: string[], connectionName: string | undefined): string[] | null {
  const settings = translate('section.settings')
  const [section, subsection, ...rest] = segments
  if (section === undefined) return [settings]
  if (!hasKey(SETTINGS_SECTION_KEYS, section) || rest.length > 0) return null
  const sectionPlaces = [translate(SETTINGS_SECTION_KEYS[section]), settings]
  if (subsection === undefined) return sectionPlaces
  // 接続の追加・編集 (connections/new、connections/<ID>) は Connections の中の画面として扱う。
  if (section === 'connections') {
    if (subsection === NEW_CONNECTION_SEGMENT) return [translate('common.addConnection'), ...sectionPlaces]
    return [translate('connectionForm.editConnection'), ...knownPlaces(connectionName), ...sectionPlaces]
  }
  if (section === 'access' && hasKey(ACCESS_SECTION_KEYS, subsection)) {
    return [translate(ACCESS_SECTION_KEYS[subsection]), ...sectionPlaces]
  }
  return null
}

/** タブの名前を作るのに使うもの。 */
interface TitleSource {
  pathname: string
  search: string
  /** URL の接続 (connectionIdInPath) の名前。一覧から引けるまでは undefined。 */
  connectionName: string | undefined
}

/** 開いている画面の場所の名前。狭い方から並べる。知らないパスは「ページが見つかりません」。 */
function pagePlaces({ pathname, search, connectionName }: TitleSource): string[] {
  const [area, ...segments] = pathSegments(pathname)
  // / は Storage へ転送するので、転送の前の一瞬も Storage の名前にしておく。
  if (area === undefined || area === 'storage') return storagePlaces(segments, search, connectionName)
  if (area === 'settings') {
    return settingsPlaces(segments, connectionName) ?? [translate('notFoundPage.pageNotFound'), translate('section.settings')]
  }
  return [translate('notFoundPage.pageNotFound')]
}

/**
 * URL に入っている接続の ID。Storage の画面 (/storage/<ID>/…) と接続の編集 (/settings/connections/<ID>) にある。
 * 接続を含まない画面では null。
 */
export function connectionIdInPath(pathname: string): string | null {
  const [area, section, connectionId] = pathSegments(pathname)
  if (area === 'storage') return section ?? null
  if (area === 'settings' && section === 'connections' && connectionId !== undefined && connectionId !== NEW_CONNECTION_SEGMENT) return connectionId
  return null
}

/** URL の場所と接続の名前から document.title の文字列を作る。 */
export function documentTitle(source: TitleSource): string {
  return `${pagePlaces(source).join(PLACE_SEPARATOR)}${PRODUCT_SEPARATOR}${PRODUCT_NAME}`
}
