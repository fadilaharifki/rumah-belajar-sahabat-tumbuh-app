import { NextResponse } from 'next/server';
import { clearSessionCookies } from '@/lib/serverAuth';

export async function POST() {
  await clearSessionCookies();
  return NextResponse.json({ success: true, message: 'Berhasil keluar' });
}
