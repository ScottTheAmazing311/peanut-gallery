import { NextResponse } from 'next/server';

export async function GET() {
  return NextResponse.json({ message: 'Tracks API — Coming in M2' });
}

export async function POST() {
  return NextResponse.json({ message: 'Create track — Coming in M2' }, { status: 501 });
}
