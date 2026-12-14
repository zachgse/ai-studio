import { NextResponse, type NextRequest } from 'next/server';
import { isLoopbackHost } from '@/lib/host';

/** Refuse any request whose Host isn't loopback: blocks DNS rebinding for pages and API routes alike. */
export function proxy(request: NextRequest) {
  if (!isLoopbackHost(request.headers.get('host'))) {
    return new NextResponse('Claude Studio only answers on 127.0.0.1 or localhost.', { status: 421, headers: { 'content-type': 'text/plain' } });
  }
  return NextResponse.next();
}

export const config = {
  // Static build files carry no data; everything else (pages, /api, the event stream) is checked.
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
