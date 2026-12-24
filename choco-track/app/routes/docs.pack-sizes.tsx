import { Link } from "react-router";
import { Figure } from "../docs/Figure";
import styles from "../docs/docs.module.css";

export const meta = () => [{ title: "Pack sizes - ChocoTrack documentation" }];

export default function PackSizesPage() {
  return (
    <>
      <h1>Pack sizes</h1>
      <p>
        Products often ship in boxes: minis in boxes of 100, some bars in fives. A pack size tells ChocoTrack how many units are in a box, so a suggested
        transfer is always a <strong>whole number of boxes</strong>, never a partial one.
      </p>
      <p>
        Pack sizes are set in <strong>Settings</strong>, in the <strong>Pack Size</strong> section. A new install starts with every variant shipping one
        at a time, so set these before you create real transfers.
      </p>

      <h2 id="default">The default pack size</h2>
      <p>
        <strong>Default pack size</strong> applies to every variant that is not in a group. It is a whole number from 1 to 1,000. The built-in value is 1.
      </p>
      <Figure
        file="10-settings-pack-size.png"
        alt="The Pack Size card in Settings: a default pack size of 1, then group 1 with a pack size of 5 and 36 variants, and group 2 with a pack size of 100 and 23 variants, each with Add products and Remove group buttons"
        caption="Settings, Pack Size: a default of 1, a group of 5 for the 60g bars and a group of 100."
      />

      <h2 id="groups">Groups</h2>
      <p>A group is a pack size plus the variants that ship in it. For example, a group of 100 for all the mini bars.</p>
      <ol>
        <li>Press <strong>Add a pack size group</strong>, and type its size (1 to 1,000).</li>
        <li>Press <strong>Add products</strong> in the group.</li>
        <li>
          Search by name, SKU or barcode, and optionally choose a collection. To add a whole collection at once, choose it and press
          {" "}<strong>Add all N shown</strong> (N is the number of items listed).
        </li>
        <li>Press <strong>Save pack sizes</strong>.</li>
      </ol>
      <ul>
        <li>A variant is in at most one group. Adding it to a second group moves it.</li>
        <li>Remove a variant from a group with its <strong>Remove</strong> button, or the whole group with <strong>Remove group</strong>. The variants go back to the default.</li>
        <li>Nothing is matched by name. Renaming a variant in Shopify does not change its group.</li>
        <li>Save is disabled until a change is made, and a size that is not a whole number from 1 to 1,000 shows a message instead of saving.</li>
      </ul>

      <h2 id="rounding">How quantities are rounded</h2>
      <p>For each variant going to a location, ChocoTrack works out how many units are needed to reach the maximum, then:</p>
      <ol>
        <li>Rounds <strong>down</strong> to whole boxes, the most that does not go over the maximum.</li>
        <li>
          If that would leave the location <strong>below its minimum</strong>, rounds <strong>up</strong> to the smallest number of boxes that reaches the
          minimum, even if that passes the maximum. The line is marked <strong>Rounded up</strong>.
        </li>
        <li>Takes boxes from each source only in whole boxes of what it holds above its own minimum.</li>
      </ol>
      <p>Examples:</p>
      <table>
        <thead>
          <tr><th>Pack</th><th>Min / max</th><th>On hand</th><th>Suggested</th><th>Why</th></tr>
        </thead>
        <tbody>
          <tr><td>12</td><td>10 / 30</td><td>4</td><td>24</td><td>26 are needed; two boxes (24) stay under the maximum, and 28 is above the minimum.</td></tr>
          <tr><td>100</td><td>50 / 80</td><td>10</td><td>100 (Rounded up)</td><td>Rounding down gives 0 boxes and the location would stay at 10. One box reaches the minimum, and passes the maximum.</td></tr>
        </tbody>
      </table>
      <p className={styles.note}>
        If the sources cannot supply enough whole boxes to reach the minimum, the location is shown as still short. The app never ships a partial box.
        The <Link to="/docs/transfers#shortfalls">shortfall section</Link> lists what is missing.
      </p>
    </>
  );
}
