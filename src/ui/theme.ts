import { byId } from './dom';

type Theme = 'light' | 'dark';
const KEY = 'theme';
const system = matchMedia('(prefers-color-scheme: dark)');
const root = document.documentElement;

const systemTheme = (): Theme => (system.matches ? 'dark' : 'light');
const current = (): Theme => (root.dataset.theme as Theme | undefined) ?? systemTheme();
const other = (): Theme => (current() === 'dark' ? 'light' : 'dark');

/** The button shows the theme it switches to. index.html applies a saved theme before drawing. */
export function setUpTheme(): void {
  const button = byId('theme');
  const label = (): void => {
    button.dataset.shows = other();
    button.title = `Switch to ${other()} theme`;
    button.setAttribute('aria-label', button.title);
  };
  button.addEventListener('click', () => {
    const next = other();
    // Picking the system's own theme goes back to following the system.
    const follow = next === systemTheme();
    if (follow) delete root.dataset.theme;
    else root.dataset.theme = next;
    try {
      if (follow) localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, next);
    } catch { /* storage is blocked: the choice lasts until the page closes */ }
    label();
  });
  system.addEventListener('change', label);
  label();
}
