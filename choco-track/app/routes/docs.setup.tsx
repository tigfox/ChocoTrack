import { Link } from "react-router";
import { Figure } from "../docs/Figure";
import styles from "../docs/docs.module.css";

export const meta = () => [{ title: "Setup - ChocoTrack documentation" }];

export default function SetupPage() {
  return (
    <>
      <h1>Setup</h1>
      <p>
        A new install has nothing to watch yet. The <strong>Setup guide</strong> on the Inventory page walks you through four steps. Until you finish it,
        ChocoTrack shows no low-stock alerts anywhere, and the sidebar link reads <code>Inventory (setup)</code>.
      </p>

      <h2 id="before">Before you start</h2>
      <ul>
        <li>
          In Shopify, each product you want to watch must have <strong>Track quantity</strong> turned on, and a count (even 0) at each location that stocks
          it. A product with no stock record at a location is left out of transfers to that location.
        </li>
        <li>Open ChocoTrack from <strong>Apps</strong> in the Shopify admin. To give other staff access, use Shopify&rsquo;s <strong>Settings &gt; Users</strong>.</li>
        <li>
          Optional: a variant&rsquo;s <code>choco_track.display_name</code> metafield is the name ChocoTrack shows for it. Without one, the variant title is used.
        </li>
      </ul>

      <h2 id="guide">The setup guide</h2>
      <p>The guide sits at the top of the Inventory page. Steps 1 and 2 tick themselves from your data, so you can leave and come back.</p>
      <table>
        <thead>
          <tr><th>Step</th><th>Required</th><th>Done when</th></tr>
        </thead>
        <tbody>
          <tr><td>1. Choose the products to watch</td><td>Yes</td><td>At least one product is tracked</td></tr>
          <tr><td>2. Set a minimum and maximum</td><td>Yes</td><td>At least one variant has a minimum and maximum</td></tr>
          <tr><td>3. Set up transfers</td><td>No</td><td>Transfer sources are saved, or you press <strong>Skip</strong></td></tr>
          <tr><td>4. Turn on alerts</td><td>Yes</td><td>You press <strong>Turn on alerts</strong></td></tr>
        </tbody>
      </table>
      <p>Each step has buttons that open the right place in <strong>Settings</strong>. All of the settings below live on the Settings page, in the Inventory section.</p>

      <h2 id="products">Step 1: choose the products to watch</h2>
      <ol>
        <li>Open <strong>Settings</strong>, then <strong>Tracked products</strong>, and press <strong>Add products</strong>.</li>
        <li>Search by product name, or pick a collection to narrow the list.</li>
        <li>Press <strong>Track</strong> beside each product. Press <strong>Stop tracking</strong> to undo it.</li>
      </ol>
      <p>
        A product you have just tracked can take about 10 seconds to appear in Shopify&rsquo;s search. ChocoTrack adds it to the list straight away so nothing looks lost.
      </p>
      <Figure
        file="08-settings-tracked-products.png"
        alt="The Tracked products card in Settings: an Add products button, a search box, and a Min and Max field for every location on each variant, with Save, Reset and Untracked controls"
        caption="Settings, Tracked products: a Min and Max for each location, a Save per row and the Untracked checkbox."
      />

      <h2 id="targets">Step 2: set a minimum and maximum</h2>
      <p>
        Under <strong>Tracked products</strong>, every variant of every tracked product has a <strong>Min</strong> and <strong>Max</strong> field for each
        location. A variant is watched at a location once it has targets there.
      </p>
      <ul>
        <li>The <strong>minimum</strong> is how low is too low. Below it, the variant is <strong>Low</strong>.</li>
        <li>The <strong>maximum</strong> is how much you want on hand after a restock.</li>
        <li>Both are whole numbers, and the minimum cannot be above the maximum.</li>
        <li>Press <strong>Save</strong> on each row. Rows save one at a time.</li>
        <li>A location with no targets for a variant is not watched for it and shows a dash.</li>
      </ul>
      <p>
        Tick <strong>Untracked</strong> on a variant you do not want in the report, in alerts or in transfers. It saves at once and keeps its targets, so
        unticking it brings it back as it was. This is handy when you track a product for one variant (a 60g bar) but not the others (its multipacks).
      </p>
      <p className={styles.note}>
        If someone else saved the same variant first, you will see &ldquo;Someone else changed these targets&rdquo;. Reload the page and enter yours again;
        nothing is overwritten silently.
      </p>

      <h2 id="sources">Step 3: choose the transfer sources</h2>
      <p>
        Under <strong>Transfer sources</strong>, add the locations that supply the others (for example the Warehouse and the Factory), put them in the
        order they should be tried, and press <strong>Save sources</strong>. Every other location is a destination.
      </p>
      <Figure
        file="09-settings-transfer-sources.png"
        alt="The Transfer sources card in Settings listing Factory and Warehouse in order with Up, Down and Remove buttons, and Add a source buttons for the other locations"
        caption="Settings, Transfer sources. Factory is tried first, then Warehouse."
      />
      <ul>
        <li>A source only gives what it holds <em>above its own minimum</em>, so a transfer never pushes a source below target.</li>
        <li>A source that has no minimum for a variant can give all of its stock. Give each source a minimum if it should keep a floor.</li>
        <li>
          Also set up <Link to="/docs/pack-sizes">pack sizes</Link> here if products ship in boxes, and
          {" "}<Link to="/docs/predictive-inventory">Predictive Inventory</Link> if you want sales to count. Both are optional.
        </li>
      </ul>

      <h2 id="alerts">Step 4: turn on alerts</h2>
      <p>
        The last step shows what will start, for example &ldquo;12 variants are watched. 3 are low right now.&rdquo; Press <strong>Turn on alerts</strong>. Then:
      </p>
      <ul>
        <li>The red banner and <strong>Low</strong> marks appear on the Inventory page.</li>
        <li>The sidebar link shows a count, such as <code>Inventory (3)</code>.</li>
        <li><strong>Suggest transfers</strong> appears. See <Link to="/docs/transfers">Creating transfers</Link>.</li>
      </ul>
      <p>Nothing turns alerts on by itself, even after you save more targets. When the guide shows 4 of 4 you can close it with the X.</p>

      <h2 id="later">Pausing and starting over</h2>
      <p>On the Settings page, <strong>Setup guide and reset</strong> has two buttons.</p>
      <ul>
        <li><strong>Pause alerts and restart setup</strong> turns alerts off and brings the guide back. Everything else is kept.</li>
        <li>
          <strong>Reset all settings</strong> clears tracked products, targets, Untracked switches, transfer sources and pack sizes, and restarts the guide.
          Products, inventory counts and collections in Shopify are not changed. It cannot be undone, so it asks you to confirm.
        </li>
      </ul>

      <h2 id="checklist">Checklist</h2>
      <ul>
        <li>Track quantity is on, and each location has a count, for every product you watch.</li>
        <li>Products are tracked, and each has a minimum and maximum at the locations that stock it.</li>
        <li>Transfer sources are saved, in the order they should be tried.</li>
        <li>You pressed <strong>Turn on alerts</strong>.</li>
      </ul>
    </>
  );
}
