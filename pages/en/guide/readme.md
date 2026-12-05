---
description: Write a directory README. Markdown editing, deletion, and history.
---

# Keep READMEs next to your data

Write descriptions of a directory in its `README.md`. In Storage, it appears in the **README** panel above the file list. It supports Markdown, and you can check its edit history.

## Write a directory README

Open the directory in Storage and click **Edit README**, the pencil button to the right of the README heading. If there is no README yet, you can write one with **Create README**. Record things such as the contents, file formats, processing conditions, and notes on usage. You cannot create a README at a path that has no objects.

<Screenshot src="/screenshots/en/storage-directory.png" alt="README shown above the file list" caption="You can read the description of a directory before opening any of its files." />

<Screenshot src="/screenshots/en/readme-edit.png" alt="README editing screen with the file list and the Markdown editor side by side" caption="You can edit Markdown while inserting files from the list on the left into the body." />

Click the name of a file or directory in the list on the left of the editor to insert a link into the body. You can narrow the list with **Filter by name (prefix match)**.

Click **Preview** above the editor to see the unsaved body as it will look in the README panel. Click **Edit** to go back to typing. If you click a name in the list on the left while the preview is shown, the editor returns and the link is inserted. If you try to leave the page before saving, mado asks whether to discard your unsaved changes.

The README body is written back to S3. This requires a writable connection, a connection setting that allows **Edit READMEs**, and permission to edit READMEs (Curator or Admin). Without them, the edit and create buttons are not shown.

## Set your signature

A saved README records its editor by the signature set in **Settings → Account**. The editor shows "Saved as …" at the bottom, and you cannot change the name there. You cannot save without a signature, so set one in Account first. The signature belongs to your account and remains the same across browsers.

## Delete a README

Empty the body and click **Save** to delete `README.md` after a confirmation. The deletion is also kept in the history.

## Check changes in the history

Click **History**, the clock button, to see who edited, when, and the past versions of the body. This button appears only when the connection has recorded edit history. **Load this version into the editor** loads a past body into the editor. Loading it does not change the README until you save.

<Screenshot src="/screenshots/en/readme-history.png" alt="README edit history" caption="Open the history when you want to see how something was updated." />
