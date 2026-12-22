'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Logo } from '@/components/Logo';
import { Icon } from '@/components/Icon';
import { navFor } from '@/lib/admin';
import { useMe } from '@/lib/session';
import { useBadges } from '@/lib/badges';
import { clearSession } from '@/lib/admin-auth';

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { me } = useMe();
  const nav = navFor(me?.roles);
  const badges = useBadges();

  function signOut() {
    clearSession();
    router.replace('/admin/login');
  }

  return (
    <aside className="hidden w-64 shrink-0 flex-col border-r border-maroon-800/40 bg-maroon-950 text-paper/80 lg:flex [html[data-reading]_&]:hidden">
      <div className="border-b border-white/10 px-6 py-5">
        <Logo tone="light" />
      </div>
      <nav className="flex-1 space-y-1 p-4" aria-label="Admin">
        {nav.map((item) => {
          const active =
            item.href === '/admin'
              ? pathname === '/admin'
              : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={[
                'flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors',
                active
                  ? 'bg-gold-400 text-maroon-900'
                  : 'text-paper/70 hover:bg-white/10 hover:text-white',
              ].join(' ')}
            >
              <Icon name={item.icon} size={19} />
              <span className="flex-1">{item.label}</span>
              {item.badge && badges?.[item.badge] ? (
                <span
                  aria-label={`${badges[item.badge]} waiting`}
                  className={[
                    'min-w-5 rounded-full px-1.5 py-0.5 text-center text-[11px] font-semibold leading-tight',
                    active ? 'bg-maroon-900 text-gold-300' : 'bg-gold-400 text-maroon-900',
                  ].join(' ')}
                >
                  {badges[item.badge] > 99 ? '99+' : badges[item.badge]}
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>
      <div className="border-t border-white/10 p-4">
        <button
          type="button"
          onClick={signOut}
          className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-paper/70 hover:bg-white/10 hover:text-white"
        >
          <Icon name="logout" size={19} /> Sign out
        </button>
      </div>
    </aside>
  );
}
