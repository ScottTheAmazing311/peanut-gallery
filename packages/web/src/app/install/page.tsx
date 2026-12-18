import Link from 'next/link';
import { CHROME_STORE_URL } from '@peanut-gallery/shared';

export const metadata = {
  title: 'Get the extension · Peanut Gallery',
  description: 'How to add the Peanut Gallery extension to Chrome and start using it.',
};

const STEPS: { title: string; body: React.ReactNode }[] = [
  {
    title: 'Open Peanut Gallery on the Chrome Web Store',
    body: (
      <>
        Use the button above on a computer. It works in Chrome and in browsers built on it, such
        as Edge, Brave and Arc. Phones and tablets can&apos;t install extensions, but they can
        still join a Watch Party from this site.
      </>
    ),
  },
  {
    title: 'Click "Add to Chrome"',
    body: (
      <>
        Chrome lists what the extension can do and asks you to confirm. Click{' '}
        <strong className="font-medium text-[#f5f2eb]">Add extension</strong>. It is free.
      </>
    ),
  },
  {
    title: 'Pin it to your toolbar',
    body: (
      <>
        Click the puzzle-piece icon at the top right of the browser, find Peanut Gallery in the
        list and click the pin next to it. The peanut icon now stays in view.
      </>
    ),
  },
  {
    title: 'Open a movie and click the peanut',
    body: (
      <>
        Start a movie or show on your streaming site, then click the Peanut Gallery icon to pick a
        commentary track or start a Watch Party. If the movie tab was already open before you
        installed, reload that tab once.
      </>
    ),
  },
  {
    title: 'Make an account only if you want to record',
    body: (
      <>
        Watching needs no account. To record your own commentary, sign up with a username and a
        password. You will be shown a recovery code: save it, because it is the only way to reset
        a forgotten password.
      </>
    ),
  },
];

export default function InstallPage() {
  return (
    <main className="mx-auto max-w-2xl px-4 pb-28 pt-12 sm:px-6">
      <h1 className="font-display text-3xl font-bold tracking-tight text-[#f7f3ea]">
        Get the extension
      </h1>
      <p className="mt-3 text-sm leading-relaxed text-[#b9b6af]">
        The extension plays your friends&apos; commentary right on top of the movie and keeps a
        Watch Party in step when someone pauses or skips. Setting it up takes about a minute.
      </p>

      <a
        href={CHROME_STORE_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-6 inline-block rounded-lg bg-[#f5f2eb] px-5 py-2.5 text-sm font-medium text-[#0b0b0d] transition-colors hover:bg-[#e8a838]"
      >
        Add to Chrome
      </a>

      <ol className="mt-10 space-y-7">
        {STEPS.map((step, i) => (
          <li key={step.title} className="grid grid-cols-[2rem_1fr] gap-x-3">
            <span className="font-display text-xl font-bold leading-7 text-[#e8a838]">{i + 1}</span>
            <div>
              <h2 className="text-base font-medium leading-7 text-[#f5f2eb]">{step.title}</h2>
              <p className="mt-1 text-sm leading-relaxed text-[#b9b6af]">{step.body}</p>
            </div>
          </li>
        ))}
      </ol>

      <p className="mt-10 text-sm text-[#8e8c87]">
        Not on a computer?{' '}
        <Link href="/party" className="text-[#d6d1c7] underline hover:text-[#f7f3ea]">
          Join a Watch Party from this site
        </Link>{' '}
        instead.
      </p>
    </main>
  );
}
