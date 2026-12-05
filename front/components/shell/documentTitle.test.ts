import { describe, expect, it } from 'vitest'
import { setLocale } from '../../i18n/locale'
import { connectionIdInPath, documentTitle } from './documentTitle'

/** connectionName は URL の接続の名前。省くと、まだ一覧から引けていないときの名前になる。 */
function titleOf(path: string, connectionName?: string): string {
  const url = new URL(path, 'http://localhost')
  return documentTitle({ pathname: url.pathname, search: url.search, connectionName })
}

describe('URL に入っている接続', () => {
  it('Storage の画面と接続の編集では ID を返し、接続の追加やほかの画面では null を返す', () => {
    expect(connectionIdInPath('/storage/c1/audio-datasets/')).toBe('c1')
    expect(connectionIdInPath('/settings/connections/c1')).toBe('c1')
    expect(connectionIdInPath('/settings/connections/new')).toBeNull()
    expect(connectionIdInPath('/settings/connections')).toBeNull()
    expect(connectionIdInPath('/storage')).toBeNull()
  })
})

describe('ブラウザのタブの名前', () => {
  it('ディレクトリでは、今いるディレクトリ・バケットの順に並べ、製品名を後ろに付ける', () => {
    expect(titleOf('/storage/c1/audio-datasets/raw/samples/')).toBe('samples — audio-datasets | mado S3 Data Catalog')
  })

  it('バケットの直下ではバケットの名前だけを出す', () => {
    expect(titleOf('/storage/c1/audio-datasets/')).toBe('audio-datasets | mado S3 Data Catalog')
  })

  it('URL に符号化された名前は読める形に戻す', () => {
    expect(titleOf('/storage/c1/example-bucket/%E9%9F%B3%E5%A3%B0%20data/')).toBe('音声 data — example-bucket | mado S3 Data Catalog')
  })

  it('プレビューを開いているときは、見ているファイルの名前を先に出す', () => {
    expect(titleOf('/storage/c1/example-bucket/raw/?preview=raw%2Fa.wav')).toBe('a.wav — raw — example-bucket | mado S3 Data Catalog')
  })

  it('tar の中のファイルを開いているときは、そのファイルの名前を tar の名前より先に出す', () => {
    expect(titleOf('/storage/c1/example-bucket/raw/?preview=raw%2Fset.tar&entry=.%2Faudio%2Fa.wav'))
      .toBe('a.wav — set.tar — raw — example-bucket | mado S3 Data Catalog')
  })

  it('同じバケットを持つ接続を見分けられるように、Storage の画面には接続の名前を入れる', () => {
    expect(titleOf('/storage/c1/audio-datasets/samples/', 'Research storage')).toBe('samples — audio-datasets — Research storage | mado S3 Data Catalog')
    expect(titleOf('/storage/c1/audio-datasets/samples/?preview=samples%2Fa.wav', 'Archive storage'))
      .toBe('a.wav — samples — audio-datasets — Archive storage | mado S3 Data Catalog')
    expect(titleOf('/storage/c1/', 'Research storage')).toBe('Research storage — Storage | mado S3 Data Catalog')
    expect(titleOf('/storage/c1/?view=capacity', 'Research storage')).toBe('バケット容量メトリクス — Research storage — Storage | mado S3 Data Catalog')
    expect(titleOf('/storage/c1/edit-readme/example-bucket/docs/', 'Research storage'))
      .toBe('READMEを編集 — docs — example-bucket — Research storage | mado S3 Data Catalog')
  })

  it('バケットの一覧と、容量メトリクス・タグ検索の画面は Storage の中の画面として出し、接続の名前が分かるまでは省く', () => {
    expect(titleOf('/storage')).toBe('Storage | mado S3 Data Catalog')
    expect(titleOf('/storage/c1/')).toBe('Storage | mado S3 Data Catalog')
    expect(titleOf('/storage/c1/?view=capacity')).toBe('バケット容量メトリクス — Storage | mado S3 Data Catalog')
    expect(titleOf('/storage/c1/?view=tags')).toBe('タグ検索 — Storage | mado S3 Data Catalog')
  })

  it('README の編集では、編集している場所を後ろに足す', () => {
    expect(titleOf('/storage/c1/edit-readme/example-bucket/docs/')).toBe('READMEを編集 — docs — example-bucket | mado S3 Data Catalog')
  })

  it('接続の追加と編集は、画面の見出しを Connections の前に出し、編集では接続の名前も入れる', () => {
    expect(titleOf('/settings/connections/new')).toBe('接続を追加 — Connections — Settings | mado S3 Data Catalog')
    expect(titleOf('/settings/connections/c1', 'Research storage')).toBe('接続を編集 — Research storage — Connections — Settings | mado S3 Data Catalog')
    expect(titleOf('/settings/connections/c1')).toBe('接続を編集 — Connections — Settings | mado S3 Data Catalog')
  })

  it('Settings のタブは、タブ・Settings の順に並べる', () => {
    expect(titleOf('/settings/connections')).toBe('Connections — Settings | mado S3 Data Catalog')
    expect(titleOf('/settings/account')).toBe('Account — Settings | mado S3 Data Catalog')
    expect(titleOf('/settings/access/users')).toBe('Users — Access — Settings | mado S3 Data Catalog')
    expect(titleOf('/settings/access/tokens')).toBe('Access Tokens — Access — Settings | mado S3 Data Catalog')
    expect(titleOf('/settings/access/audit')).toBe('Audit — Access — Settings | mado S3 Data Catalog')
  })

  it('無いページは「ページが見つかりません」にする', () => {
    expect(titleOf('/storagex')).toBe('ページが見つかりません | mado S3 Data Catalog')
    expect(titleOf('/settings/unknown')).toBe('ページが見つかりません — Settings | mado S3 Data Catalog')
    expect(titleOf('/settings/access/unknown')).toBe('ページが見つかりません — Settings | mado S3 Data Catalog')
  })

  it('英語の画面では区分の名前を英語で出す', () => {
    setLocale('en')
    expect(titleOf('/storage/c1/?view=capacity')).toBe('Bucket capacity metrics — Storage | mado S3 Data Catalog')
    expect(titleOf('/unknown')).toBe('Page not found | mado S3 Data Catalog')
  })
})
