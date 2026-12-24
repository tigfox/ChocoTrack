import { Link } from "react-router";
import { DOC_PAGES } from "../docs/pages";
import styles from "../docs/docs.module.css";

export const meta = () => [{ title: "ChocoTrack documentation" }];

export default function DocsIndex() {
  return (
    <>
      <h1>ChocoTrack documentation</h1>
      <p>
        ChocoTrack is a Shopify app for inventory. You choose the products to watch and a minimum and maximum for each location. It flags what is low
        and suggests transfers between locations, which it creates as <strong>draft transfers in Shopify</strong>. Nothing is sent until a person opens
        the draft in Shopify and marks it ready.
      </p>
      <p>New here? Read the pages in this order.</p>
      <ol className={styles.cards}>
        {DOC_PAGES.map((page) => (
          <li key={page.path}>
            <Link to={page.path}>{page.title}</Link>
            <div>{page.summary}</div>
          </li>
        ))}
      </ol>
      <p className={styles.note}>
        The Inventory page is for reading. Products, targets, transfer sources, pack sizes and Predictive Inventory are all changed in the app&rsquo;s
        <strong> Settings</strong> page.
      </p>
    </>
  );
}
