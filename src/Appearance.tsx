import { useSyncExternalStore } from 'react';

const modes = ['System', 'Light', 'Dark'];
function current() {
  const mode = localStorage.getItem('appearance');
  return mode && modes.includes(mode) ? mode : 'System';
}
function subscribe(update: () => void) {
  window.addEventListener('appearance', update);
  window.addEventListener('storage', update);
  return () => {
    window.removeEventListener('appearance', update);
    window.removeEventListener('storage', update);
  };
}

export function watchAppearance() {
  const media = matchMedia('(prefers-color-scheme: dark)');
  function apply() {
    const mode = current();
    const dark = mode === 'Dark' || (mode === 'System' && media.matches);
    const root = document.documentElement;
    root.dataset.mode = dark ? 'Dark' : 'Light';
    root.dataset.accent = localStorage.getItem('accent') || 'Teal';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0b121b' : '#f5f2e9');
  }
  apply();
  const stop = subscribe(apply);
  media.addEventListener('change', apply);
  return () => {
    stop();
    media.removeEventListener('change', apply);
  };
}

export function Appearance({ label = 'Appearance' }: { label?: string }) {
  const mode = useSyncExternalStore(subscribe, current, () => 'System');
  return (
    <select aria-label={label} className="appearance" value={mode} onChange={e => {
      localStorage.setItem('appearance', e.target.value);
      window.dispatchEvent(new Event('appearance'));
    }}>
      {modes.map(value => <option key={value} value={value}>{value === 'System' ? 'System default' : value}</option>)}
    </select>
  );
}
