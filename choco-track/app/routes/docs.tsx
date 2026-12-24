import { Link, NavLink, Outlet } from "react-router";
import { DOC_PAGES, DOCS_HOME } from "../docs/pages";
import styles from "../docs/docs.module.css";

/** Public documentation shell: no sign-in, no Shopify. Every page below it renders inside `<main>`. */
export default function DocsLayout() {
  return (
    <div className={styles.shell}>
      <a className={styles.skip} href="#content">Skip to the documentation</a>
      <header className={styles.header}>
        <Link to={DOCS_HOME}>ChocoTrack documentation</Link>
      </header>
      <div className={styles.body}>
        <nav className={styles.nav} aria-label="Documentation">
          <ul>
            <li>
              <NavLink to={DOCS_HOME} end>Overview</NavLink>
            </li>
            {DOC_PAGES.map((page) => (
              <li key={page.path}>
                <NavLink to={page.path}>{page.title}</NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <main id="content" className={styles.content}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
