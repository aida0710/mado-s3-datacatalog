-- 定期計測は、ストレージのbucketの一覧に無くなったbucketを計測の対象 (storage_capacity_targets) から外す。
-- 定期計測はmedia workerが動かすので、外すための削除の権限を足す。計測の履歴 (snapshots) は消さない。
GRANT DELETE ON storage_capacity_targets TO mado_worker;
