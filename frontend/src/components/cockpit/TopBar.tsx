'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { StatusDot } from './StatusDot';

const NAV = [
  { href: '/', label: 'OVERVIEW' },
  { href: '/matching', label: 'DISPATCH' },
  { href: '/agents', label: 'CONSOLE' },
];

export function TopBar() {
  const pathname = usePathname();
  return (
    <header className="sticky top-0 z-30 h-12 border-b border-line bg-bg-base/85 backdrop-blur-md">
      <div className="h-full px-4 lg:px-6 flex items-center justify-between gap-6">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2 group">
            <div className="relative w-6 h-6 flex items-center justify-center">
              <div className="absolute inset-0 border border-drone/60 rotate-45" />
              <div className="absolute inset-1 bg-drone rounded-sm" />
            </div>
            <span className="font-mono text-sm font-semibold tracking-cockpit text-ink-high">
              SKYMOBILIZE
            </span>
            <span className="label-micro hidden sm:inline">v0.W3.1</span>
          </Link>

          <nav className="hidden md:flex items-center gap-1 ml-2">
            {NAV.map((item) => {
              const active = pathname === item.href ||
                (item.href !== '/' && pathname.startsWith(item.href));
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={[
                    'h-8 px-3 flex items-center font-mono text-xs uppercase tracking-cockpit',
                    'border rounded-sm transition-all',
                    active
                      ? 'border-drone/40 text-drone bg-drone/5'
                      : 'border-transparent text-ink-mid hover:text-ink-high hover:bg-bg-elev',
                  ].join(' ')}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-4">
          <div className="hidden sm:flex items-center gap-2">
            <StatusDot tone="match" pulse />
            <span className="label-micro text-match">SYS · ONLINE</span>
          </div>
          <div className="hidden lg:flex items-center gap-2 text-ink-low">
            <span className="label-micro">OPS</span>
            <span className="font-mono text-xs num text-ink-mid">6,493</span>
          </div>
        </div>
      </div>
    </header>
  );
}
