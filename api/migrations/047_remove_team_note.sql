-- Home の Team note をやめたので、そのためだけにあった権限と表を片付ける。
-- 監査ログ (audit_events) の note.* の行は、過去の記録として残す。

-- トークンから Team note の権限を外す。
WITH removed_permissions AS (
  DELETE FROM service_account_key_permissions WHERE permission LIKE 'notes:%' RETURNING key_id
)
UPDATE service_account_keys SET revision = revision + 1 WHERE id IN (SELECT key_id FROM removed_permissions);

-- Team note の権限だけを持っていたトークンは、できる操作が無くなる。権限の無いトークンは作れない決まりなので無効にする。
UPDATE service_account_keys k
   SET disabled_at = now(), revision = k.revision + 1
 WHERE k.revoked_at IS NULL AND k.disabled_at IS NULL
   AND NOT EXISTS (SELECT 1 FROM service_account_key_permissions p WHERE p.key_id = k.id);

DROP TABLE notes_history;
DROP TABLE notes;
