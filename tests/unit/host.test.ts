import { describe, expect, it } from 'vitest';
import { isLoopbackHost } from '@/lib/host';

describe('isLoopbackHost', () => {
  it('accepts loopback names with or without a port', () => {
    for (const h of ['127.0.0.1:3000', 'localhost:3100', 'LOCALHOST', '[::1]:3000', '127.0.0.1']) expect(isLoopbackHost(h)).toBe(true);
  });
  it('refuses other names, including rebinding look-alikes', () => {
    for (const h of [null, '', 'evil.example:3000', 'localhost.evil.example', '127.0.0.1.nip.io:3000', 'localhost:3000@evil', '127.0.0.2:3000', '0.0.0.0:3000', '192.168.1.5:3000', '[::1]x:3000', 'localhost:abc']) {
      expect(isLoopbackHost(h)).toBe(false);
    }
  });
});
