---
description: Check text, JSON, images, and video without downloading them. Move to the previous or next file, change the width, and pin previews.
---

# View text, images, and video

Click a file's row in Storage to open its preview. The preview's location is part of the URL, so sharing that URL opens the same file.

## Move to the previous or next file and close with Escape

Use **Previous file** and **Next file**, the up and down arrow buttons on the bar above the preview, to move to the neighboring file in the list. These moves do not add entries to the browser history.

Press **Escape** to close the preview and return focus to the row you opened. When the screen is narrower than 900 px, the preview opens as a sheet from the bottom of the screen, and the list behind it is dimmed. Close the sheet by clicking the dimmed area behind it, pressing **Escape**, or clicking **Close preview** (the × button). The list keeps its scroll position. Click **Enter full screen** to expand the sheet to the whole screen, and **Exit full screen** to return to the original height. After you close it, the sheet opens at the original height next time.

## Read text and JSON

Text and JSON appear in the panel on the right. The bar above the body shows the number of lines, **Format**, and icon buttons. The name of each button appears in its tooltip. Use **Format** to choose a different highlighting format, and **Wrap lines** (the button with a bent arrow) to wrap long lines. For Markdown files, **Render Markdown** (the eye button) shows the formatted text. Click **Copy content** at the right end of the bar to copy the displayed text to the clipboard.

<Screenshot src="/screenshots/en/text-preview.png" alt="Preview showing the contents of metadata.json on the right" caption="You can read metadata and config files while keeping the file list in view." />

For large text files, mado loads only the beginning and shows "Showing only the first … of …." with the total size. The copy button is then named **Copy the shown …** and copies only the part that is shown. Download the file when you need all of it. An empty file shows "This file is empty".

## Open images

Images open in the same preview, together with their resolution and file size. Click an image to view it at actual size, and press **Escape** to close that view. To save the original file, use **Download**, the button with a down arrow on the bar above the preview.

<Screenshot src="/screenshots/en/image-preview.png" alt="Image preview showing spectrogram.png" caption="An image file opened in the preview. You can save the original file with the download button on the bar above." />

## Play and seek video

Video in formats your browser can play, such as MP4, is supported. For a standalone video file, mado fetches only the parts it needs, so you can play and seek without waiting for the whole file. Files of 500 MB, 1 GB, or larger are also supported.

<Screenshot src="/screenshots/en/video-preview.png" alt="Video preview showing sample.mp4" caption="Use the browser's player to control the playback position and volume." />

Whether a video plays depends not only on its file extension but also on its video and audio codecs. If no picture appears, see [Troubleshooting](../reference/troubleshooting.md#video-playback).

## Change the width and pin previews side by side

On a wide screen, drag the left edge of the preview to change its width. The browser remembers the width. **Reset preview width**, the rotating arrow button on the bar above, resets it; it appears only after you change the width.

Click **Pin**, the pin button on the bar above, to keep the preview at the bottom of the screen. You can still see the pinned content after you open another file or move to another directory. Each card also shows the connection name, bucket, and folder. You can pin a tar archive itself, and its card shows the list of its contents. You can also pin individual files inside a tar from the screen where you open the entry.

<Screenshot src="/screenshots/en/pinned-preview.png" alt="An image opened while JSON stays pinned at the bottom of the screen" caption="Keep the content you want to refer to and move on to another file." />

Pinned cards line up in a single row in the dock at the bottom of the screen, and the row scrolls sideways when there are many. Drag the boundary at the top of the dock to change its height. You can also focus the boundary and press **↑** or **↓**. The browser remembers the height.

Pins stay after a reload in the same tab. If you remove them all at once with **Unpin all**, you can bring them back with the **Undo** that appears.
