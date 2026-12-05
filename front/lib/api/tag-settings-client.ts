import { TagWithUsageList } from '../../../api/shared/schemas/tag-settings'
import { API_BASE, requestApi } from './http'

// Settings のタグの管理が使う、割り当ての件数つきのタグの一覧。件数は付け外しのたびに変わり、
// 消す前の判断に使うので、ほかの画面のタグの一覧 (tagsClient.tags) と違ってキャッシュしない。
export const tagSettingsClient = {
  tagsWithUsage: () => requestApi(`${API_BASE}/tags`, TagWithUsageList),
}
