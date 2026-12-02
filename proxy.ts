import { NextResponse, type NextRequest } from 'next/server';
import { ACCESS_COOKIE, REFRESH_COOKIE, VERSION_COOKIE, getVerifiedSessionVersion } from '@/lib/session-version';

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname === '/login' || pathname.startsWith('/api/') || pathname.startsWith('/_next/') || pathname.includes('.')) {
    return NextResponse.next();
  }

  const accessToken = request.cookies.get(ACCESS_COOKIE)?.value;
  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;
  const versionCookie = request.cookies.get(VERSION_COOKIE)?.value;
  if (accessToken || refreshToken || versionCookie) {
    try {
      if (!await getVerifiedSessionVersion(versionCookie, accessToken, refreshToken)) {
        const response = NextResponse.redirect(new URL('/login', request.url));
        for (const name of [ACCESS_COOKIE, REFRESH_COOKIE, VERSION_COOKIE]) response.cookies.delete(name);
        response.headers.set('Cache-Control', 'private, no-store');
        return response;
      }
    } catch (error) {
      console.error('Session version lookup failed', error instanceof Error ? error.name : 'UnknownError');
      return new NextResponse('The session could not be verified. Try again shortly.', {
        status: 503,
        headers: { 'Cache-Control': 'private, no-store' },
      });
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
