# Building transfers with ChocoTrack Inventory

A guide for store managers. Screenshots are from the Creek Lake Confections store; your numbers and products will differ.

## What ChocoTrack does

Every store has a **minimum** and a **maximum** for each product it carries. The goal is simple: **each store should be stocked between its minimum and its maximum on restock day (Friday).**

ChocoTrack's Inventory section helps you get there. It:

1. **Looks at current stock** at every location: what is on the shelf, what is already on its way, and what is already in a draft transfer.
2. **Reads recent orders** to predict what each store will sell between now and Friday. A product that is fine today but will probably run out by Friday gets included.
3. **Uses Pack Sizes** to work out exactly how many units to send. Products ship in whole boxes (for example, minis in boxes of 100), so every quantity is a whole number of boxes.

It then **suggests transfers**: what to send, from where, to where. You review them and create **draft transfers in Shopify**. Nothing is sent until you open the draft in Shopify and mark it ready.

You do not set minimums, maximums or Pack Sizes, and you do not choose which products are tracked. Those are managed in **Settings** by whoever administers the app. If something looks wrong in those numbers, tell them.

## The Inventory page

Open **ChocoTrack** in the Shopify admin. It opens on **Inventory**.

- Each **row** is a tracked product variant. Each **column** is a location.
- Each cell shows the **available** count and the target as `min / max`. If stock is on its way, you also see the **incoming** number. If a draft transfer already includes it, you see **+N in draft**.
- Marks in a cell:
  - **Low** (red): available is below the minimum.
  - **Low, restock on the way** (yellow): below the minimum, but incoming and drafted stock will bring it back up.
  - **Over max** (blue): above the maximum. This is information only.
  - A dash means this location has no target for the product.
- **Search** finds a product, variant or SKU. **Low only** shows just the items that are low.
- The location checkboxes show or hide columns. This only changes your view. Hidden locations still count toward suggestions. Your choice is remembered in your browser.
- **Refresh** reloads the numbers from Shopify. Use it after stock changes elsewhere.
- The **Inventory (N)** count in the sidebar is the number of items currently low.

![The Inventory page: a banner with the count of items below the minimum, search and location filters, and one row per product with a column per location](images/01-inventory-overview.png)

In the picture, the Market Store column shows **Low** on every row (the red bar), while the Cafe column shows **Over max** (the blue bar) on several. The red banner at the top says how many items are below their minimum, and **Show only low** filters the table to them.

The Inventory page is for reading. You cannot change targets here.

## Building transfers

1. Click **Suggest transfers**. The button shows how many items are low right now.
2. Wait a moment. If Predictive Inventory is on for any store, ChocoTrack reads recent orders ("Reading recent sales to forecast what each location will sell by Friday..."). The list can grow once this finishes, because items expected to run short by Friday are added.
3. Read the list. It is grouped by route, for example **Warehouse to Market Store**, with one line per product: `24 x Rum Caramel - Mini`.

![The Suggested transfers window listing Factory to Market Store with a quantity per product, a Create draft in Shopify button, and Create all at the bottom](images/02-suggested-transfers.png)

4. Click **Create draft in Shopify** on a single route, or **Create all** for every route.
5. A **Draft transfers created** section appears with an **Open draft** link per transfer, and **All transfers in Shopify**.

![After creating, a green message says one draft transfer was created, with an Open draft link and All transfers in Shopify](images/03-draft-created.png)

6. Click **Open draft**. Shopify shows the draft transfer (here #T0009, Factory to Market Store) with the quantity to move for each product and what each location will hold afterwards. Check it, change a quantity if you need to, and when it is correct, mark it ready in Shopify (the button there reads **Mark as in transit**).

![The draft transfer in Shopify, with a Move quantity per product and the stock at Factory and Market Store before and after](images/04-shopify-draft.png)

Back on the Inventory page, click **Refresh**. The cells now show **+N in draft** and **Low, restock on the way**, and **Suggest transfers** drops to 0 because the drafts cover what was low.

![After refreshing, the Market Store cells show +30 in draft and a Low, restock on the way mark](images/05-in-draft.png)

Drafts made by the app are tagged `choco-track`. They count as "in draft" on the Inventory page, so a suggestion does not come back after you create it. Creating a draft always recalculates from fresh data, so the final quantities can differ slightly from what you saw if stock or orders changed in between.

## How the quantity is worked out

For each product at each store:

- **Have** = available + incoming + already in drafts.
- A product is **included** if it is below its minimum now. At stores with Predictive Inventory on, it is also included if it is **expected to be below its minimum by Friday**, based on recent sales.
- The quantity aims to bring the store up to its **maximum** (plus whatever is expected to sell before Friday, so it is back near the maximum on Friday).
- Quantities are **whole Pack Size boxes**. ChocoTrack rounds down to the nearest box. It never sends more than **one box above the maximum**.
- If rounding down would leave the store below its minimum, it rounds **up** to a full box instead and marks the line **Rounded up**.
- Sending locations (such as the Warehouse and Factory) only give what they hold **above their own minimum**, and only in whole boxes. If the first source cannot cover it, the next one is tried. Stores that are already below their minimum are served before stores that are only expected to run short.

Example: boxes of 12, minimum 10, maximum 30, the store sells about 20 a week and it is Tuesday (3 days to Friday). It has 14 now. That is above the minimum, but about 9 will sell by Friday, leaving 5. So it is included, and 24 units (two boxes) are suggested.

## Badges on the list

Hover over any badge for a longer explanation.

![The Suggested transfers window with badges at the top (4 added by the Friday forecast, 2 not stocked at Market Store) and Low by Friday on individual lines](images/06-forecast-suggestions.png)

For example, hovering over **Low by Friday** shows how many are expected to sell:

![The tooltip on a Low by Friday badge: Expected to be below the minimum by Friday: about 42 sold by then](images/07-low-by-friday-tooltip.png)

The orange **Simulated sales** badge in the first picture appears only in the test copy of the app, which uses made-up sales to show this screen. You will not see it in the live store.

| Badge | Meaning |
|---|---|
| **Low by Friday** | Not below the minimum yet, but expected to be by Friday. Hover to see how many are expected to sell. |
| **Short on Friday** | Even with this transfer, the item is expected to be below the minimum on Friday. |
| **Rounded up** | Rounded up to a full box so the store stays at its minimum. The quantity may pass the maximum. |
| **N added by the Friday forecast** | How many items are on the list only because of the sales forecast. |
| **N not stocked at (store)** | Left off because Shopify has no stock record for these products at that store. They need to be stocked there in Shopify first. Hover to see which ones. |
| **Forecast limited** | Sales could not be fully read (see below), so suggestions use the plain minimum and maximum. |
| **Simulated sales** | Test data only. You should not see this in a live store. |

## When there is not enough to send

Below the list you may see sections that need a person's decision:

- **Not enough stock at the source locations to fully cover**: lists each item and store, how many are still short of the maximum, and whether the store is **still below the minimum**. The sources cannot supply it. The shortfall is shown instead of being hidden. Consider ordering or producing more.
- **Not sent: already at the most the shelf should hold**: the item is expected to sell out before Friday, but the store already holds one box above its maximum, so nothing more is sent. If this keeps happening, the maximum or box size is too small. Tell your administrator.
- **No source locations set** or **Transfer suggestions are off**: the app is not fully set up, or draft transfers could not be read. Contact your administrator.

## Good to know

- **Sales forecast.** It averages the last few weeks of orders (4 by default), counted when an order ships from a location, minus returns restocked there. Sales are assumed to be even across the week, so a busy weekend is not modelled. A new product with too little history is judged on current stock only.
- **Forecast limits.** The app can read about 60 days of orders and at most 1,000 per request. If orders cannot be read, or there are more than 1,000 in the window, you will see **Forecast limited**. Suggestions still work, using minimum and maximum only. A single shipment of more than 50 different products may be undercounted.
- **Predictive Inventory is per location.** It is switched on in Settings for the stores that use it. Other stores use the plain minimum and maximum rule.
- **New products** can take about 10 seconds to appear after they are added to tracking.
- **Two people** building transfers at once: drafts created by one person count as "in draft" for the other after **Refresh**. Refresh before you create.

## Quick reference

1. Open **Inventory**. Click **Refresh** if you have been away.
2. Check the Low cells and the sidebar count.
3. **Suggest transfers**, then review the routes and badges.
4. **Create draft in Shopify** or **Create all**.
5. **Open draft**, check it, and mark it ready in Shopify.
6. Report shortfalls, "not stocked" items and repeated "Short on Friday" lines to your administrator.

## Questions to confirm before publishing

- Is the restock day Friday for every store? (It is a single setting for the whole store.)
- Who is the administrator named in this guide, and how do managers reach them?
- Who marks drafts ready and ships them: the same manager, or the Warehouse team?
- Should the guide say how often to build transfers (daily, or on a set day)?
