import AdminUserMenu from '@/components/AdminUserMenu';
import styles from '../admin.module.css';

export default function AdminPendingPage() {
  return (
    <div className={styles.page}>
      <div className={styles.loginBox}>
        <h1 className={styles.brand}>Waiting for approval</h1>
        <p className={styles.sub}>
          Your account is in. An admin needs to approve you before you can
          create a piece. You can sign out and come back once that is done.
        </p>
        <nav className={styles.nav}>
          <AdminUserMenu />
        </nav>
      </div>
    </div>
  );
}
