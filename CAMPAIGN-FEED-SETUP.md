# Connect the private Fiondell campaign spreadsheet

This integration uses a read-only Google Apps Script web app that returns only explicitly visible campaigns. **Do not publish the source spreadsheet or share its private cover files publicly.** All rows marked Hidden, blank or unrecognized remain excluded from data and cover responses.

## One-time setup

1. Open the **Fiondell Campaigns** spreadsheet, then **Extensions → Apps Script**.
2. Open [campaign-feed.gs](campaign-feed.gs) in this repository. Copy its entire contents into Code.gs in Apps Script, replacing only the default empty starter function (preserve any other existing scripts).
3. Save. Select `setupCampaignFeed` in the function menu and click **Run**. Authorize the script from your Google account. This records the bound spreadsheet ID in its private Script Properties.
4. Choose **Deploy → New deployment → Web app**. Choose **Execute as: Me** and **Who has access: Anyone** (not only signed-in users). Deploy. Approve permissions if requested.
5. Copy the Web app URL ending in `/exec`. Open the URL in an incognito/signed-out browser. If every campaign is Hidden, it should return `{"ok":true,"campaigns":[]}`.
6. Send the URL to the website maintainer (or place it in `campaign-feed.config.js` in this repository). Do not use the test URL ending in /dev.

The site reads the live sheet on arrival, every 60 seconds while open, when its tab becomes visible, and when manually refreshed. No new code or site deployment is required for sheet edits.

## Manage campaigns

- Add a new row under the header row in the Campaigns tab.
- Use `Ongoing`, `On pause` (or `Paused`), or `Completed` in the Status column.
- Set Visibility to `Visible` or `Public` only for campaigns you want everyone to be able to read. Set it to `Hidden` to remove it from listings. Blank/unknown visibility fails closed.
- Add a private Google Drive file link in Campaign image URL (column M), or a publicly accessible HTTPS image URL. The optional file chip in column N is for your own spreadsheet convenience. The script can serve Drive PNG, JPEG, GIF, or WebP covers up to 8 MiB, but only when their row is currently visible.
- Keep descriptions, dates, and names suitable for public readers for any visible campaign.
- All existing rows can remain Hidden until you're ready to publish them. Changing a status moves that card, while a new visible row creates a new card.

Hiding a row prevents future feed and image responses; it cannot retract information or images that a visitor has already viewed or saved. The website refreshes within about a minute for active visitors. If the feed fails, the site clears listings rather than displaying potentially outdated visibility.

