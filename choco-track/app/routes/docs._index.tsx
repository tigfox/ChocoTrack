import { Link } from "react-router";
import { DOC_PAGES } from "../docs/pages";
import styles from "../docs/docs.module.css";

export const meta = () => [{ title: "ChocoTrack documentation" }];

export default function DocsIndex() {
  return (
    <>
      <h1>ChocoTrack documentation</h1>
      <p>
        ChocoTrack is a Shopify app that helps you manage inventory across multiple locations. You choose the products to watch and a minimum and maximum for each location. It flags what is low
        and suggests transfers between locations, which it creates as <strong>draft transfers in Shopify</strong>.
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
      <aside className={styles.note} aria-label="Help">
        If you would like to use ChocoTrack to manage inventory in your Shopify store, please contact{" "}
        <a href="mailto:chocotrack@franson.nyc">chocotrack@franson.nyc</a>
      </aside>
    </>
  );
}
