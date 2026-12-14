// Browser notifications and the tab title. Client-only.

/** Ask once, from a click: browsers only show the prompt during a user gesture. */
export function askNotifyPermission(): void {
  if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') void Notification.requestPermission();
}

export function notify(title: string, body: string, onClick: () => void): void {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const n = new Notification(title, { body, tag: `studio-${title}-${body}`, icon: '/favicon.ico' });
  n.onclick = () => {
    window.focus();
    onClick();
    n.close();
  };
}

/** "(2) ✓ Claude Studio": open asks first, then a tick when a run finished unseen. */
export function tabTitle(asks: number, unseenDone: boolean): string {
  return `${asks ? `(${asks}) ` : ''}${unseenDone ? '✓ ' : ''}Claude Studio`;
}
