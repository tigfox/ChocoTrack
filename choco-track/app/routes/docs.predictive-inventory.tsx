import { Link } from "react-router";
import { Figure } from "../docs/Figure";

export const meta = () => [{ title: "Predictive Inventory - ChocoTrack documentation" }];

export default function PredictivePage() {
  return (
    <>
      <h1>Predictive Inventory</h1>
      <p>
        A location should be stocked between its minimum and maximum on <strong>restock day</strong> (Friday unless you change it). Without Predictive
        Inventory, an item is only added to a transfer once it is already below its minimum. With it, an item that is fine today but will probably sell down
        below its minimum before restock day is added too, and the transfer aims for the maximum <em>on</em> that day.
      </p>
      <p>It is switched on per location, and is off until you turn it on.</p>

      <h2 id="settings">Turning it on</h2>
      <p>Open <strong>Settings</strong>, then <strong>Predictive Inventory</strong>.</p>
      <table>
        <thead>
          <tr><th>Setting</th><th>Default</th><th>What it does</th></tr>
        </thead>
        <tbody>
          <tr><td>Turn on for</td><td>Off</td><td>One checkbox per destination location. Transfer sources are not listed, because they supply stock rather than receive it.</td></tr>
          <tr><td>Restock day</td><td>Friday</td><td>The day every location should be stocked by. One day for the whole store. On that day itself, plans are for the next one, because a draft made today cannot arrive for today.</td></tr>
          <tr><td>Lookback (weeks)</td><td>4</td><td>How many weeks of past sales are averaged. From 1 to 8, because Shopify only shares about 60 days of orders.</td></tr>
          <tr><td>Safety factor</td><td>1.0</td><td>Multiplies the expected sales. 1.2 adds a 20% buffer. From 0.5 to 3.</td></tr>
          <tr><td>Minimum history (weeks)</td><td>2</td><td>An item newer than this gets no forecast and is judged on current stock alone. At most the lookback.</td></tr>
        </tbody>
      </table>
      <p>Press <strong>Save Predictive Inventory</strong>. The Shopify permission to read orders (<code>read_orders</code>) must be approved for the store.</p>
      <Figure
        file="11-settings-predictive.png"
        alt="The Predictive Inventory card in Settings: a Turn on for checkbox for Cafe and Market Store, a Restock day of Friday, a Lookback of 4 weeks, a Safety factor of 1 and a Minimum history of 2 weeks"
        caption="Settings, Predictive Inventory, with its default values. Both locations are off until you tick them."
      />

      <h2 id="rule">The rule</h2>
      <p>For each variant at a location where Predictive Inventory is on:</p>
      <ol>
        <li><strong>Have</strong> = available + incoming + already in drafts.</li>
        <li><strong>Weekly average</strong> = units sold over the lookback, divided by its weeks (or by the item&rsquo;s age, if it is younger).</li>
        <li><strong>Expected</strong> = the weekly average x days until restock day / 7 x the safety factor, rounded up. Days are counted in the store&rsquo;s time zone.</li>
        <li>The item is <strong>included</strong> if <em>have</em> is below the minimum, or <em>have - expected</em> is below the minimum.</li>
        <li>The transfer aims for <em>maximum + expected</em>, so stock sells down to the maximum by restock day. It never puts a location more than one box above the maximum.</li>
        <li>If the quantity would still leave restock day below the minimum, one more box is added when the ceiling allows. Otherwise the line says <strong>Short on Friday</strong>.</li>
      </ol>
      <p>
        <strong>Example.</strong> Boxes of 12, minimum 10, maximum 30. The location sells about 20 a week, today is Tuesday (3 days to Friday), and it has 14.
        Expected sales are 9, so Friday stock would be 5, below the minimum. The item is included. The aim is 30 + 9 = 39, so 24 units (two boxes) are
        suggested. It arrives at 38 and sells down to 29 by Friday. Without Predictive Inventory, nothing would be suggested, because 14 is above 10.
      </p>
      <p>
        Sources follow the same rules as before: they give only what they hold above their own minimum, in whole boxes. See <Link to="/docs/pack-sizes">pack sizes</Link>.
      </p>

      <h2 id="sales">Where sales come from</h2>
      <ul>
        <li>Fulfilled orders, credited to the location they shipped from, minus returns that were restocked there. Cancelled orders and unfulfilled orders do not count.</li>
        <li>Sales are read <strong>only when asked</strong>: when you open <strong>Suggest transfers</strong> or create drafts, and when you press <strong>Predict Sales</strong>. They are kept until you press <strong>Refresh</strong>. Nothing is stored.</li>
        <li>The Inventory page, the Low marks and the Suggest transfers button count use current stock only.</li>
      </ul>

      <h2 id="predict-sales">Predict Sales</h2>
      <p>
        <strong>Predict Sales</strong>, beside Refresh on the Inventory page, reads recent orders and shows the average units sold a week in a small line under each
        variant&rsquo;s <strong>Total</strong> (all locations), and in each location&rsquo;s cell, to the right of the count. It works even when Predictive Inventory is off.
      </p>
      <Figure
        file="12-predict-sales.png"
        alt="The Inventory table after pressing Predict Sales: a small line under the Total of 321 for Cherry Blossom Dark, and a small figure such as about 40 per week to the right of the count in each location cell"
        caption="After Predict Sales, a small line under Total shows the average units sold a week in all locations, and each location shows its own figure to the right of its count."
      />
      <ul>
        <li><code>≈12/wk</code> is about 12 a week. <code>&lt;1/wk</code> is under one. <code>0/wk</code> is none.</li>
        <li><code>-</code> means not enough history yet (less than the Minimum history setting).</li>
        <li>The line under Total adds up every location and ignores the location checkboxes. A location&rsquo;s own figure is for that location only, so it goes away with its column. Each figure is rounded on its own, so a row&rsquo;s locations may not add up exactly to its Total (a location with more returns than sales also counts as none).</li>
        <li>It uses the same lookback and the same rule everywhere, and matches the weekly average Suggest transfers uses for that location.</li>
        <li>The numbers stay until you press <strong>Refresh</strong>.</li>
      </ul>
      <p>If orders cannot be read (for example the permission is not approved yet), a warning says so and the table is unchanged.</p>

      <h2 id="limits">Limits to know about</h2>
      <ul>
        <li>
          <strong>Forecast limited</strong>: if orders cannot be read, or the read had to stop early (a time limit, or Shopify slowing the app down), the list says so and falls back
          to the plain minimum and maximum. If a read stops early, averages use the days it did cover.
        </li>
        <li>Sales are assumed to be even across the week. A busy weekend is not modelled.</li>
        <li>Only the last 60 days or so of orders are available.</li>
        <li>An order placed before the lookback window but shipped inside it is missed. This errs low.</li>
        <li>A single shipment or refund of more than 50 different products is cut at 50, so a very large order undercounts those items.</li>
        <li>A four-week average does not know about promotions or seasons. Use the safety factor to add a buffer.</li>
        <li>An item that sells faster than one box over the maximum can cover in a week will keep showing <strong>Short on Friday</strong>. That is the signal that its maximum or box size is too small.</li>
      </ul>
    </>
  );
}
