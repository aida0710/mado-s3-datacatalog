---
description: Bucket capacity trends, breakdowns by directory, directory summaries, and the cost and time of transfers.
---

# Check capacity changes and transfer costs

**Bucket capacity metrics** in a connection show the results of periodically measuring each bucket's capacity and object count. For the directories directly under a bucket, you can also see a breakdown of up to the top 50 by capacity.

<Screenshot src="/screenshots/en/capacity.png" alt="Capacity metrics trend chart and breakdown by directory" caption="Switch the time range to see increases and decreases for each bucket or directory." />

## Open a bucket's trend and breakdown

In Storage, open the bucket list and click **View bucket capacity metrics** below the search boxes. At the top level of a bucket, the link of the same name opens the page and scrolls to that bucket's card. If the connection does not allow directory scans or bucket capacity scans, neither link is shown. The **Time range** is 90 days by default. The chart's horizontal axis covers the whole selected range, and gaps in measurement are joined with dotted lines.

Below the title, the totals of capacity and object count for all buckets are shown. For a connection whose capacity is set in the connection settings, the limit and usage percentage are added, and the value turns to a warning color when it exceeds the limit. The scheduled measurement line shows the interval and the times of the next and last runs. If scheduled measurement keeps failing, the number of consecutive failures and the reason are shown.

The immediate subdirectories table in each bucket's card shows the top 5 by capacity. **Show … more** shows the rest, up to the top 50 that the measurement keeps. Anything not in the table is grouped into the last row (such as **Other directories and root files**), so the **Share** column adds up to 100%. From a directory's row, **Show history** shows that directory's trend.

**Refresh view** reloads the saved measurement results. To count S3 capacity again, use **Measure all buckets now**. This button is shown only to users who can manage connections. The measurement interval and whether measurement runs are managed in the [connection settings](../setup/connections.md).

Even when the bucket list cannot be retrieved from the storage, the measured values and the state of scheduled measurement are still shown. Check the connection settings, such as the keys.

## Count the contents of the directory you have open

If the directory has not been summarized yet, click **Summarize directory** in the file list. If it has, click **Breakdown**. You can see the object count, total size, and breakdowns by subdirectory and by extension with their shares. Summarizing uses S3 list requests and does not download file contents. Starting a summary requires permission to run jobs (Operator or Admin).

<Screenshot src="/screenshots/en/scan.png" alt="Object count, size, and breakdown by extension for a directory's contents" caption="Completed summaries are still there the next time you open them." />

The time of the summary appears on the fetch time bar of the list. If you click **Cancel** during a summary, or an error occurs partway, the count reached so far is shown, and a partial summary is marked "(partial)". If **Scan again** fails, the previous result stays on screen along with the failure and its reason.

## Compare the cost and time for each destination

After summarizing, open **Transfer estimate** to compare the cost and time of moving the data to another connection. This is an estimate only; the screen does not transfer any files. When there are many candidates, narrow them with **Filter by provider**.

<Screenshot src="/screenshots/en/estimate.png" alt="Transfer estimates to Archive storage and AWS S3" caption="The costs and times on this screen are sample values set up for the screenshot." />

| Column | What it includes |
| --- | --- |
| **Duration** | Optimistic to pessimistic time, based on bandwidth and object count |
| **Initial cost** | Costs of egress from the source, retrieval, and GET and PUT requests |
| **Monthly cost** | Additional cost of keeping the data stored at the destination |

A connection whose bucket list could not be retrieved in the latest scheduled measurement is marked **Cannot connect**. When the estimate is based on a partial summary, the screen says so and notes that the actual cost and time will be higher.

If you set the read and write bandwidth in the connection settings to measured values, the time estimates reflect them. Free tiers and existing usage are not taken into account, so these numbers are not the amount you will actually be billed. When the prices are out of date, fetch them again with **Update pricing** (this requires permission to run jobs).
