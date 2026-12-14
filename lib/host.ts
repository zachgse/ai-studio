// DNS-rebinding defence. A malicious site can point its own domain at 127.0.0.1, which makes its
// pages same-origin with this server; but the browser still sends that domain in the Host header.
// So only loopback host names are served. Pure, so it is unit-tested directly.

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);

/** True when a Host header names this machine's loopback interface (any port). */
export function isLoopbackHost(host: string | null): boolean {
  if (!host) return false;
  const h = host.trim().toLowerCase();
  const name = h.startsWith('[') ? h.slice(0, h.indexOf(']') + 1) : h.split(':')[0];
  const port = h.slice(name.length);
  return LOOPBACK.has(name) && (port === '' || /^:\d{1,5}$/.test(port));
}
