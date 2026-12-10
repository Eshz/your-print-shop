import type {Metadata} from 'next';
import Link from 'next/link';
import {isProdigiAdmin, prodigiAdminConfigured} from '@/lib/prodigi-admin';
import {prodigiConfigurationIssue} from '@/lib/prodigi';
import {signOut} from './actions';
import {AdminSignIn, ProdigiDashboard} from './dashboard';
import styles from './prodigi.module.css';

export const metadata: Metadata = {
  title: 'Prodigi Sandbox | Little Makes',
  robots: {index: false, follow: false},
};

export default async function ProdigiAdminPage() {
  const authorized = await isProdigiAdmin();

  return (
    <main className={styles.shell}>
      <div className={styles.topBar}>
        <Link href="/" className="logo" aria-label="Little Makes home"><span className="logo-mark" aria-hidden="true">✳</span>little makes</Link>
        {authorized && <form action={signOut}><button className={styles.textLink}>Sign out</button></form>}
      </div>
      {authorized ? (
        <>
          <div className={styles.intro}>
            <div>
              <h1>Prodigi Sandbox</h1>
              <p>Explore the print catalogue and price delivery to Israel.</p>
            </div>
            <a className={styles.textLink} href="https://www.prodigi.com/print-api/docs/" target="_blank" rel="noreferrer">API documentation ↗</a>
          </div>
          <ProdigiDashboard configurationIssue={prodigiConfigurationIssue()} />
        </>
      ) : (
        <div className={`${styles.panel} ${styles.signIn}`}>
          <h1>Prodigi admin</h1>
          {prodigiAdminConfigured()
            ? <AdminSignIn />
            : <p>Admin access is unavailable. Set the integration’s admin access key to enable sign-in.</p>}
        </div>
      )}
    </main>
  );
}
