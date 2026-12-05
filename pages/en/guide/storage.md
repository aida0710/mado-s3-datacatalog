---
description: Switch connections and move through buckets and directories. Search, tags, keyboard navigation, share links, and reading the fetch time.
---

# Find buckets and files

When you select a connection in Storage, its buckets are listed. Click the pin in the **In use** column at the left of a bucket you use often to group it at the top of the list as **Buckets in use**. These pins are shared with everyone, and clicking the pin again removes it. This is separate from **Pin**, which keeps a [preview](./preview.md) at the bottom of the screen.

<Screenshot src="/screenshots/en/storage-buckets.png" alt="The bucket list in Storage with the buckets in use" caption="Click a bucket name to open it. To switch to another storage, use Connection." />

Above the bucket list, you can also search in other ways.

| Field or link | What you can do |
| --- | --- |
| **Search README** | Search the README bodies in this connection with a phrase of two or more characters. Matching lines are shown as excerpts |
| **Go to S3 path** | Paste `s3://bucket/key` or a mado web URL to open that location |
| **Search tags** | Choose a tag and list the places that have it across the connection |

## Move through directories and go back with the breadcrumbs

Click a directory's row to move down one level. Use the breadcrumbs above the page title to go back to a parent directory or the bucket list. If the directory has a README, it appears above the file list.

The **Ext** column of the file list shows each file's extension. Long names wrap onto up to two lines, and anything that does not fit is cut off with "…". Hover over a name to see all of it in a tooltip.

<Screenshot src="/screenshots/en/storage-directory.png" alt="README and file list of the samples directory" caption="You can check the README, directories, and files on the same screen." />

## Move between rows with the keyboard

Press Tab once to enter a list table, then move between rows with **↑**, **↓**, **Home**, and **End**. **Enter** opens a directory, or opens the preview for a file. Pressing **Enter** again on the row whose preview is open moves focus to the preview heading. The bucket list and the table of a tar file's contents work the same way.

## Narrow the list with search and tags

File name search matches the start of the name (**prefix match**). To include lower levels as well, turn on **Recursive search**. Recursive search compares from the start of the path, so to find something inside a subdirectory, type the directory name first, as in `dir/name`. If the list continues, use the pagination above the table (at the right end of the fetch time bar) or below it to go to the next page. Below the table, the numbers of the pages you have opened are listed, and when there are many, the middle ones are shortened, as in "1 … 6 7 8 … 13".

In environments where tags are enabled, use **Assign tags** in a row's actions menu to add tags to buckets, directories, and files. Above the list, **Filter by tag** opens a list of tags with a search field. Choosing tags narrows the page you are viewing to the rows that have any of them. **Search everything below by tag** searches below the current directory by tag. You manage tag definitions and turn on tag display in **Settings → Features**, where the tag list also shows how many places each tag is assigned to.

## Check the fetch time and refresh if needed

The list and the README show their fetch time. The color of the list shows how much time has passed since the information was fetched from S3.

| Time elapsed | Display |
| --- | --- |
| Less than 1 hour | No color |
| 1–3 hours | Green |
| 3–6 hours | Yellow |
| 6–12 hours | Orange |
| 12–24 hours | Red |
| 24 hours or more | Dark red |

When you need the latest list, such as right after adding files to S3, click **Reload**, the circular arrow button on the fetch time bar, to fetch it again.

## Copy a web URL to share

Click **⋯** at the right end of a row to open its actions menu (announced as "Actions for {name}" by screen readers). For a file, the menu has the following items in this order. Only the operations that the connection and your account allow are shown.

| Action | Use |
| --- | --- |
| **Add to synchronized player** | Line up audio in the [synchronized player](./audio.md) (audio files only) |
| **Pin** | Keep the preview at the bottom of the screen |
| **Assign tags** | Add or remove tags |
| **Download this file** | Save the original file to your computer |
| **Copy web URL** | Open the mado preview at the same location |
| **Copy S3 URL** | Use `s3://bucket/key` in scripts or notes |

People who receive a web URL also need access permission for that connection and a network that can reach mado. Copying a link does not grant any access permission.

## If you cannot find an action

mado does not show buttons for operations you cannot use. When the connection disables some operations, a notice such as "Disabled for this connection: …" appears above the list. Operations that need a permission you do not have (a bucket's **In use** pin, **Assign tags**, **Summarize directory**, and so on) are either hidden or shown disabled with the permission they need. You can check your permissions under **Permissions** in **Settings → Account**.
