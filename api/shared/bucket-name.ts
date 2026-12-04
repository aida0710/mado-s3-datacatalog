// バケット名として読めるかの判定。API (一覧の検索) と画面 (S3 パスの欄) で共有する。
//
// バケット名の決まりは S3 互換の実装ごとに違う (大文字や _ を許すものもある) ので、名前の
// 決まりそのものは見ない。URL やパスの区切りになるため、どの実装でもバケット名に入らない文字だけを断る。
// 例: Web URL を貼った `http://host/...` の `http:` や、空白を含む文字列。
const CHARACTER_NEVER_IN_BUCKET_NAME = /[\s:/?#\\]/

export function isPossibleBucketName(name: string): boolean {
  return name !== '' && !CHARACTER_NEVER_IN_BUCKET_NAME.test(name)
}
