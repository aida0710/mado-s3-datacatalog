import { pack as tarPack } from 'tar-stream'

export interface PackedEntry {
  name: string
  size: number
  /** 本体を埋めるバイト。中身を確かめるテストが値で見分けられるようにする。 */
  fill: number
}

// 名前とサイズを指定したエントリを順に並べた tar を丸ごと組み立てる。
export async function packTarEntries(entries: readonly PackedEntry[]): Promise<Buffer> {
  const p = tarPack()
  const chunks: Buffer[] = []
  const done = new Promise<void>((res, rej) => {
    // tar-stream の pack は Buffer を流すが、streamx の data の型は unknown。
    p.on('data', (chunk: unknown) => chunks.push(chunk as Buffer))
    p.on('end', res)
    p.on('error', rej)
  })
  for (const { name, size, fill } of entries) p.entry({ name, size }, Buffer.alloc(size, fill))
  p.finalize()
  await done
  return Buffer.concat(chunks)
}
