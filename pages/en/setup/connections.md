---
description: Set up connections to S3-compatible storage, check connections, choose the default connection, and configure allowlists, allowed operations, and scheduled measurements.
---

# Set up storage connections

You can register and edit S3-compatible storage in **Settings → Connections**. You need Admin permission to manage connections.

<Screenshot src="/screenshots/en/connections.png" alt="Connections screen with Research storage, Archive storage, and AWS S3 registered" caption="For each connection, set the name, purpose, and allowed operations." />

The **Endpoint / Region** and **Access key and compatibility** columns show each connection's endpoint and region, and its access key (masked) and compatibility settings. At the right end of each row are **Open**, **Edit**, and **⋯**. The **⋯** menu (announced as "Actions for {name}" by screen readers) holds the default setting and deletion. Next to the name, the default connection has a **Default** badge, and a connection limited to some users has an **Allowlist** badge. A connection with restricted operations shows "Restrictions:" followed by the operations it disables.

## Register the endpoint and S3 credentials

Click **Add** and enter the name, endpoint, region, access key ID, and secret access key. To change a registered connection, click **Edit** in the list. Required fields are marked **Required**, and input errors appear below each field.

<Screenshot src="/screenshots/en/connection-edit.png" alt="Screen for editing the endpoint, region, and credentials of an S3 connection" caption="The endpoint in the image is an example.com sample. No real credentials are shown." />

| Field | What to set |
| --- | --- |
| **Name** | Display name shown in the **Connection** selector in Storage and in the list |
| **Endpoint** | URL of the S3-compatible API. Starts with `http://` or `https://` |
| **Region** | Region that the endpoint requires |
| **Access key ID** / **Secret access key** | S3 credentials issued for the endpoint |
| **Use path-style URLs** | Set to match the endpoint's S3-compatible implementation. MinIO and self-hosted S3-compatible servers usually need it on |
| **ListObjects API version** | V1 or V2. Choose the one the endpoint supports |

Credentials are encrypted when saved. If you don't want to change the existing credentials, leave the fields blank as the edit form instructs.

If you try to leave the page before saving, mado asks whether to discard your changes.

## Check the connection before saving

Click **Check connection** to list buckets once with the endpoint and keys you entered and see whether mado can connect. On success, the number of buckets is shown; on failure, the reason is shown.

When you save after changing how mado connects, such as the endpoint or keys, mado checks the connection automatically before saving. If it cannot connect, review the settings or choose **Save anyway**.

## Choose the default connection for Storage

Choose **Set as default** from a connection's **⋯** menu to open that connection whenever you open Storage. The default connection has a **Default** badge, and **Unset default** in the same menu removes it. When there is no default, Storage opens the connection added first. You can switch to another connection from the **Connection** selector in Storage.

## Limit which users can see a connection

By default, a connection is shown to all logged-in users. To show it only to some users, select **Allowlist** under **Who can use this connection** and specify the users to allow. Narrow the users with the search field (**Search by name or username**) and select them with the checkboxes in the list. The selected users and their count appear above the list. Remove them one at a time with ×, or all at once with **Clear selection**.

Users who are not allowed do not see the connection, and opening its URL directly returns 404. Admins who can manage connections still have access so that they can fix the settings.

## Restrict allowed operations per connection {#connection-capabilities}

<Screenshot src="/screenshots/en/connection-capabilities.png" alt="Screen for configuring preview, download, README editing, and other operations per connection" caption="You can keep lists visible while restricting fetching file contents and writing back." />

| Setting | When disabled |
| --- | --- |
| **List buckets and objects** | The lists for this connection cannot be opened |
| **File previews (text / image / audio / video)** | Text, images, audio, and video cannot be opened |
| **File downloads** | The download action is not shown |
| **Open archives (tar / tar.gz / tar.xz)** | The contents of tar and similar archives cannot be opened |
| **Audio information and waveforms** | Audio analysis is not run |
| **Spectrograms** | Spectrograms are not shown |
| **Read READMEs** | READMEs are not shown (and cannot be edited) |
| **Edit READMEs** | READMEs cannot be written back to the bucket |

Under **Allowed operations**, each operation is indented below the operation it depends on. When that operation is off, the ones below it cannot be selected. For example, turning off **List buckets and objects** turns off every other operation, and **Edit READMEs** can be selected only while **Read READMEs** is on.

The API also enforces these restrictions. A disabled operation disappears from the screens, and opening a shared URL directly returns 403. Connection-level restrictions apply to Admins too, so these settings do more than hide buttons. In Storage, the operations disabled for the connection are shown above the list.

## Configure scanning, scheduled measurements, and estimates

The scan and scheduled measurement settings are in the **Connection behavior** section, and the values used for estimates are in the **Transfer estimate** section. Both sections start closed and show the current settings on one line below the heading. Click the heading to open a section.

**Allow directory scans** and **Allow bucket capacity scans** are separate settings. Bucket capacity scans and the scan page size can be set only while directory scans are allowed. To use scheduled measurements, turn on **Measure all buckets periodically** and choose a **Capacity measurement interval** from 6 hours to 7 days.

You can set the **Scan page size** to 100, 250, 500, or 1,000 items. Reduce it for S3-compatible implementations that respond slowly to list requests.

Transfer estimates use each connection's read/write bandwidth, concurrency, provider, and capacity. Update these values once you have measured them. If you enter a capacity, the capacity metrics page shows the limit and usage, and estimates warn about transfers that would not fit.

## Delete a connection

Choose **Delete** from a connection's **⋯** menu to delete it after a confirmation. Its README edit history, favorites, tag assignments, and capacity records are deleted too, and this cannot be undone. Files in the buckets are not deleted. If you delete the default connection, Storage opens the connection added first.
