import { Link } from "react-router";
import { Figure } from "../docs/Figure";
import styles from "../docs/docs.module.css";

export const meta = () => [{ title: "Creating transfers - ChocoTrack documentation" }];

export default function TransfersPage() {
  return (
    <>
      <h1>Creating transfers</h1>
      <p>
        Every location should be stocked between its minimum and maximum on restock day. ChocoTrack looks at current stock, suggests what to send and from
        where, and creates <strong>draft transfers in Shopify</strong> for you to check. It never sends anything itself. Complete the <Link to="/docs/setup">setup</Link> first.
      </p>

      <h2 id="inventory">The Inventory page</h2>
      <p>Open ChocoTrack in the Shopify admin. It opens on <strong>Inventory</strong>, which is for reading. Targets are changed in Settings.</p>
      <ul>
        <li>Each row is a tracked variant. Each column is a location, plus a narrow <strong>Total</strong> column with the units available in all locations.</li>
        <li>A cell shows the available count and <code>min / max</code>. Incoming stock and <strong>+N in draft</strong> are shown beneath when there is some.</li>
        <li><strong>Low</strong> (red) is below the minimum. <strong>Low, restock on the way</strong> (yellow) is below the minimum, but incoming and drafted stock covers it. <strong>Over max</strong> (blue) is information only.</li>
        <li><strong>Search</strong> finds a product, variant or SKU. <strong>Low only</strong> shows just what is low. The location checkboxes hide columns in your view only; hidden locations still count in suggestions.</li>
        <li><strong>Refresh</strong> reloads from Shopify. Use it after stock changes elsewhere.</li>
        <li>The header row, Product and Total stay in view as you scroll. The sidebar count is the number of variants that are low.</li>
      </ul>
      <Figure
        file="01-inventory-overview.png"
        alt="The Inventory page: a banner with the count of items below the minimum, search and location filters, and one row per product with a column per location"
        caption="The Inventory page. The red banner counts items below their minimum, and Show only low filters the table to them."
      />

      <h2 id="suggest">Suggesting transfers</h2>
      <ol>
        <li>Press <strong>Suggest transfers</strong>. The button shows how many items are low right now.</li>
        <li>
          If <Link to="/docs/predictive-inventory">Predictive Inventory</Link> is on for any location, ChocoTrack reads recent orders first. The list can grow
          afterwards, because items expected to run short by restock day are added.
        </li>
        <li>Read the list. It is grouped by route, such as <strong>Warehouse to Market Store</strong>, with one line per variant, for example <code>24 x Rum Caramel - Mini</code>.</li>
      </ol>
      <Figure
        file="02-suggested-transfers.png"
        alt="The Suggested transfers window listing Factory to Market Store with a quantity per product, a Create draft in Shopify button, and Create all at the bottom"
        caption="Suggested transfers, grouped by route."
      />
      <p>
        Quantities are whole boxes (see <Link to="/docs/pack-sizes">pack sizes</Link>). Sources give only what they hold above their own minimum, and are tried in
        the order set in Settings. Locations already below their minimum are served before those only expected to run short.
      </p>

      <h2 id="create">Creating the drafts</h2>
      <ol>
        <li>Press <strong>Create draft in Shopify</strong> on one route, or <strong>Create all</strong> for every route.</li>
        <li>A <strong>Draft transfers created</strong> section appears with an <strong>Open draft</strong> link per transfer, and <strong>All transfers in Shopify</strong>.</li>
      </ol>
      <Figure
        file="03-draft-created.png"
        alt="After creating, a green message says one draft transfer was created, with an Open draft link and All transfers in Shopify"
        caption="The links stay on screen after the suggestion leaves the list."
      />
      <ol start={3}>
        <li>
          Press <strong>Open draft</strong>. Shopify shows the draft with a quantity per product and what each location will hold afterwards. Check it, change a
          quantity if you need to, and when it is right press <strong>Mark as in transit</strong> in Shopify.
        </li>
      </ol>
      <Figure
        file="04-shopify-draft.png"
        alt="The draft transfer in Shopify, with a Move quantity per product and the stock at Factory and Market Store before and after"
        caption="The draft in Shopify. Nothing moves until you mark it."
      />
      <p>Back on Inventory, press <strong>Refresh</strong>. The cells show <strong>+N in draft</strong> and <strong>Low, restock on the way</strong>, and the suggestion is gone.</p>
      <Figure
        file="05-in-draft.png"
        alt="After refreshing, the Market Store cells show +30 in draft and a Low, restock on the way mark"
        caption="Drafts made by ChocoTrack are tagged choco-track and count as pending, so a suggestion does not come back."
      />
      <p className={styles.note}>
        Creating a draft recalculates from fresh data, so final quantities can differ slightly from what you saw if stock or orders changed. If two people build
        transfers at the same time, press <strong>Refresh</strong> before you create, so you see each other&rsquo;s drafts. Drafts made by hand in Shopify are not
        counted unless they are tagged <code>choco-track</code>.
      </p>

      <h2 id="badges">Badges on the list</h2>
      <p>Hover over any badge for a longer explanation. Badges at the top of the window summarise the list, and badges on a line explain that line.</p>
      <table>
        <thead>
          <tr><th>Badge</th><th>Meaning</th></tr>
        </thead>
        <tbody>
          <tr><td>Low by Friday</td><td>Not below the minimum yet, but expected to be by the restock day (Friday unless you changed it).</td></tr>
          <tr><td>Short on Friday</td><td>Even with this transfer, the item is expected to be below its minimum on the restock day.</td></tr>
          <tr><td>Rounded up</td><td>Rounded up to a full box so the location stays at its minimum. The quantity may pass the maximum.</td></tr>
          <tr><td>N added by the Friday forecast</td><td>How many items are listed only because of the sales forecast.</td></tr>
          <tr><td>N not stocked at (location)</td><td>Left off because Shopify has no stock record for them there. Stock them at that location in Shopify first; hover to see which.</td></tr>
          <tr><td>Forecast limited</td><td>Sales could not be fully read, so the list uses the plain minimum and maximum. See <Link to="/docs/predictive-inventory#limits">the limits</Link>.</td></tr>
          <tr><td>At the ceiling</td><td>Expected to sell out, but the location already holds a box above its maximum. Consider a higher maximum or smaller boxes.</td></tr>
        </tbody>
      </table>

      <h2 id="shortfalls">When there is not enough to send</h2>
      <ul>
        <li>
          <strong>Not enough stock at the source locations to fully cover</strong> lists each item and location, how many are still missing, and whether the
          location is still below its minimum. Consider ordering or producing more.
        </li>
        <li><strong>Not sent: already at the most the shelf should hold</strong> means the location already holds a box above its maximum. If it keeps happening, raise the maximum or use smaller boxes.</li>
        <li>
          <strong>No source locations set</strong> means no transfers can be suggested until you choose sources in Settings.
          <strong> Transfer suggestions are off</strong> means the app could not read the existing drafts, or more than 50 are open, so it hides suggestions
          rather than risk doubling up. Mark or clear old drafts and press Refresh.
        </li>
      </ul>

      <h2 id="quick">Quick reference</h2>
      <ol>
        <li>Open <strong>Inventory</strong> and press <strong>Refresh</strong> if you have been away.</li>
        <li>Check the Low cells and the sidebar count.</li>
        <li>Press <strong>Suggest transfers</strong> and review each route and badge.</li>
        <li>Press <strong>Create draft in Shopify</strong> or <strong>Create all</strong>.</li>
        <li>Press <strong>Open draft</strong>, check it, and mark it ready in Shopify.</li>
        <li>Report shortfalls, &ldquo;not stocked&rdquo; items and repeated &ldquo;Short on Friday&rdquo; lines to whoever administers ChocoTrack.</li>
      </ol>
    </>
  );
}
