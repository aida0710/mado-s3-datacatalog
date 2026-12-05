import type { Pool, PoolClient } from 'pg'

// 監査の一覧の「対象」の列に出す名前 (describeAuditActivity の target.displayName) を組み立てる。
// 接続やタグの ID だけを残すと、消したあとで何だったか分からないので、記録する時点の名前を残す。

type Queryable = Pick<Pool | PoolClient, 'query'>

/** 接続の名前。見つからなければ (同時に消されたなど) ID をそのまま返す。 */
export async function readConnectionName(db: Queryable, connectionId: string): Promise<string> {
  const r = await db.query<{ name: string }>('SELECT name FROM storage_connections WHERE id = $1', [connectionId])
  return r.rows[0]?.name ?? connectionId
}

/** 接続の ID から名前を引く。見つからない ID (同時に消されたなど) は含めない。 */
export async function readConnectionNames(db: Queryable, connectionIds: string[]): Promise<Map<string, string>> {
  if (connectionIds.length === 0) return new Map()
  const r = await db.query<{ id: string; name: string }>(
    'SELECT id, name FROM storage_connections WHERE id = ANY($1::text[])', [connectionIds])
  return new Map(r.rows.map(row => [row.id, row.name]))
}

export interface StorageLocation {
  connectionName: string
  bucket: string
  /** バケットの中のキーかディレクトリ (末尾が /)。バケットそのものなら ''。 */
  path?: string
}

/**
 * 接続の中の場所の名前。「Research storage: s3://example-bucket/raw/」の形。
 * 同じバケット名が別の接続にもありうるので、接続の名前を前に付ける。
 */
export function storageLocationName({ connectionName, bucket, path = '' }: StorageLocation): string {
  return `${connectionName}: s3://${bucket}/${path}`
}

/** 接続の名前を引いて、接続の中の場所の名前を作る。 */
export async function describeStorageLocation(
  db: Queryable,
  { connectionId, bucket, path }: { connectionId: string; bucket: string; path?: string },
): Promise<string> {
  return storageLocationName({ connectionName: await readConnectionName(db, connectionId), bucket, path })
}
