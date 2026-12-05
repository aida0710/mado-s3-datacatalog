---
description: List the entries in tar, tar.gz, and tar.xz files, filter and sort them, and open individual text files or videos.
---

# Open the contents of a tar file

Click a `.tar`, `.tar.gz`, or `.tar.xz` file in Storage to open a list of the files inside the archive. You do not need to extract it and upload the files to S3 again.

<Screenshot src="/screenshots/en/tar-list.png" alt="List of MP4 and JSON files inside dataset-00001.tar" caption="Check entry names and sizes to choose a file to open." />

The list shows 50 entries per page, and you can change this to 10, 25, 50, or 100 with **Items per page**. Use **Filter this page by name** to narrow the page you are viewing, and **Sort** to switch between **Archive order**, **Name**, and **Largest first**. Once you reach the last page, the total number of entries is also shown. As in the Storage list, you can move between rows in the table with **↑** and **↓** and open an entry with **Enter**.

## Select an entry to preview it

Select a file in the list to open text, images, audio, or video individually. For JSON, you can copy the contents. For audio, use **Add to synchronized player** to line it up in the synchronized player. The bar at the top of the opened entry also has **Pin** and **Download** buttons.

<Screenshot src="/screenshots/en/tar-entry.png" alt="sample-001.json inside a tar file opened in the preview" caption="Check JSON inside an archive on its own. The share URL also includes the entry name." />

## Fetch large videos partially from uncompressed tar files

For an uncompressed `.tar`, mado fetches from S3 only the ranges needed for playback. Even if a video inside the tar is 500 MB, 1 GB, or larger, you do not need to wait for all of its data to be fetched before it plays. File positions are saved in an index, which the list, playback, and seeking all share.

| Format | How it is read |
| --- | --- |
| `.tar` | Fetches headers and the needed file data partially. Keeps fetching the rest until the index is complete |
| `.tar.gz` / `.tar.xz` | Decompresses sequentially from the start. A preview limit applies to file data |

File data inside compressed tar files is limited by `MDC_PREVIEW_TAR_ENTRY_MAX_BYTES`. Waveform and spectrogram analysis of audio has its own input limit, which is different from the limit for direct playback.

While loading, mado shows **Fetching parts…** (uncompressed tar) or **Decompressing…** (compressed tar) with the number of entries read, the amount read, and the elapsed time. For compressed tar files, the percentage of the total size is also shown. When the object is updated, the index is rebuilt.
