import { NextResponse } from 'next/server';

export async function GET() {
  return NextResponse.json({ message: 'Movie search — Coming in M2' }, { status: 501 });
}
