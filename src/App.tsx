import { Component, lazy, Suspense, useEffect, type ReactNode } from 'react';
import { useStore, sync, signIn, getState } from './lib/store';
import { Icon, Toast, useRoute, usePhone } from './components/ui';
import { demoMode } from './config';
import Dashboard from './pages/Dashboard';
import AddEntry from './pages/AddEntry';
import Transactions from './pages/Transactions';

// After an update the old screen files are gone from the server. Reload once to get the new version
// instead of showing a blank screen.
function reloadForUpdate(): boolean {
  const last = +(sessionStorage.getItem('fea.updateReload') || 0);
  if (Date.now() - last < 30000) return false; // already tried just now
  sessionStorage.setItem('fea.updateReload', String(Date.now()));
  location.reload();
  return true;
}
window.addEventListener('vite:preloadError', (e) => {
  if (reloadForUpdate()) e.preventDefault();
});
const isChunkError = (e: unknown) => /dynamically imported module|Importing a module script failed|Failed to fetch|error loading dynamically/i.test(String((e as Error)?.message || e));
function lazyPage<T extends { default: React.ComponentType }>(load: () => Promise<T>) {
  return lazy(() => load().catch((e) => {
    if (isChunkError(e) && reloadForUpdate()) return new Promise<T>(() => undefined);
    throw e;
  }));
}

// heavier, less used screens load on demand
const Reports = lazyPage(() => import('./pages/Reports'));
const Settings = lazyPage(() => import('./pages/Settings'));

/** never a blank screen: show what went wrong and a Reload button */
class ScreenGuard extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const update = isChunkError(error);
    return (
      <div style={{ padding: 24, display: 'flex', justifyContent: 'center' }}>
        <div className="card" style={{ maxWidth: 420, width: '100%', alignItems: 'center', textAlign: 'center', gap: 12 }}>
          <b style={{ fontSize: 18 }}>{update ? 'A new version of the app is ready' : 'This screen could not be shown'}</b>
          <span className="muted" style={{ fontSize: 14 }}>{update ? 'Reload to continue with the latest version.' : String(error.message || error).slice(0, 200)}</span>
          <button className="btn pri" onClick={() => location.reload()}>Reload app</button>
          <a className="link" href="#/" onClick={() => this.setState({ error: null })}>Back to Dashboard</a>
        </div>
      </div>
    );
  }
}

const NAV: [string, string, string, string][] = [
  ['/', 'Dashboard', 'home', 'Home'],
  ['/add', 'Add expense/income', 'plus', ''],
  ['/transactions', 'Transactions', 'list', 'Entries'],
  ['/reports', 'Reports', 'chart', 'Reports'],
  ['/settings', 'Settings', 'settings', 'Settings'],
];

function SyncBox() {
  const sy = useStore((s) => s.sync);
  const pending = useStore((s) => s.outbox.length);
  const last = sy.last ? new Date(sy.last) : null;
  const when = last ? `${last.toLocaleDateString('en-GB')} ${last.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : 'never';
  const label = demoMode ? 'Demo mode · sample data' : sy.state === 'syncing' ? 'Syncing…' : sy.state === 'error' ? 'Not synced' : 'SharePoint connected';
  return (
    <button className="syncbox" onClick={() => sync()} title={sy.error || 'Sync now'}>
      <b><span className={'dot' + (sy.state === 'syncing' ? ' busy' : sy.state === 'error' ? ' err' : '')} />{label}</b>
      <span>Family › Documents</span>
      <span>Last sync {when}</span>
      {pending > 0 && <span style={{ color: 'var(--warn)' }}>{pending} change(s) waiting</span>}
    </button>
  );
}

function SyncError() {
  const sy = useStore((s) => s.sync);
  if (demoMode || sy.state !== 'error') return null;
  return (
    <div role="alert" className="noprint" style={{ background: 'var(--bad-bg)', color: 'var(--bad)', padding: '10px 16px', paddingTop: 'max(10px, env(safe-area-inset-top))', display: 'flex', gap: 12, alignItems: 'center', fontSize: 14, flex: 'none' }}>
      <span style={{ flex: 1 }}><b>Not connected to Excel:</b> {sy.error}</span>
      <button className="btn" style={{ height: 36 }} onClick={() => sync()}>Try again</button>
    </div>
  );
}

function SignIn() {
  const authError = useStore((s) => s.authError);
  return (
    <div style={{ minHeight: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <div className="card" style={{ width: '100%', maxWidth: 400, borderRadius: 20, padding: '40px 32px', alignItems: 'center', gap: 28, textAlign: 'center' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
          <div className="logo" style={{ width: 56, height: 56, borderRadius: 16, fontSize: 24 }}>€</div>
          <b style={{ fontSize: 18 }}>Family Expense App</b>
        </div>
        <h1 style={{ margin: 0, fontSize: 30, letterSpacing: '-.01em' }}>Welcome back</h1>
        <button className="btn big" style={{ background: '#15202B', borderColor: '#15202B', color: '#fff', gap: 12 }} onClick={() => signIn()}>
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><rect width="9" height="9" fill="#F25022" /><rect x="11" width="9" height="9" fill="#7FBA00" /><rect y="11" width="9" height="9" fill="#00A4EF" /><rect x="11" y="11" width="9" height="9" fill="#FFB900" /></svg>
          Sign in with Microsoft
        </button>
        <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }} className="muted">
          <Icon n="shield" size={18} style={{ color: 'var(--pri)' }} />
          Private to our family
        </span>
        {authError && (
          <div className="delta bad" role="alert" style={{ whiteSpace: 'normal', textAlign: 'left', fontSize: 13, lineHeight: 1.4, padding: '10px 12px', borderRadius: 12 }}>
            Sign-in didn’t work: {authError}
          </div>
        )}
      </div>
    </div>
  );
}

export default function App() {
  const status = useStore((s) => s.status);
  const { path, params } = useRoute();
  const phone = usePhone();

  // refresh from Excel when the app comes back to the foreground
  useEffect(() => {
    const f = () => document.visibilityState === 'visible' && getStatus() === 'ready' && sync();
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, []);

  if (status === 'loading') return <div className="loading"><div className="logo">€</div></div>;
  if (status === 'signedOut') return (<><SignIn /><Toast /></>);

  const page =
    path === '/add' ? <AddEntry /> :
    path === '/transactions' ? <Transactions params={params} /> :
    path === '/reports' ? <Reports /> :
    path === '/settings' ? <Settings /> :
    <Dashboard />;

  return (
    <div className="app">
      <aside className="side">
        <div className="brand"><div className="logo">€</div><b>Family Expense App</b></div>
        {NAV.map(([p, label, icon]) => (
          <a key={p} href={'#' + p} className={'nav' + (p === '/add' ? ' add' : path === p ? ' on' : '')} aria-label={label}>
            <Icon n={icon} /><span className="lbl">{label}</span>
          </a>
        ))}
        <SyncBox />
      </aside>
      <main className="main">
        <SyncError />
        <ScreenGuard key={path}>
          <Suspense fallback={<div className="loading muted">Loading…</div>}>{page}</Suspense>
        </ScreenGuard>
      </main>
      {phone && path !== '/add' && (
        <nav className="tabs" aria-label="Main">
          {NAV.map(([p, label, icon, short]) =>
            p === '/add' ? (
              <a key={p} href="#/add" className="tab add" aria-label={label}><Icon n="plus" /></a>
            ) : (
              <a key={p} href={'#' + p} className={'tab' + (path === p ? ' on' : '')}><Icon n={icon} />{short}</a>
            ),
          )}
        </nav>
      )}
      <Toast />
    </div>
  );
}

const getStatus = () => getState().status;
