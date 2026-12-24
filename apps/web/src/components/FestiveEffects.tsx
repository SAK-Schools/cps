'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import type { FestiveSeason } from '@/lib/festive';

/**
 * Starts the effects once the page is interactive. The engine is loaded on
 * demand, so visitors never download it outside the season.
 */
export function FestiveEffects({
  season,
  greeting,
  name,
}: {
  season: FestiveSeason;
  greeting: string;
  name: string;
}) {
  const pathname = usePathname();

  // Each page has its own hero, so the effects start again on a new page.
  useEffect(() => {
    let stop: (() => void) | undefined;
    let gone = false;
    import('@/lib/festive-engine').then(({ startFestive }) => {
      if (gone) return;
      stop = startFestive(season, {
        hero: 'main section.isolate',
        colours: ['#8f2430', '#6e1f23', '#f4f1ea'],
      });
    });
    return () => {
      gone = true;
      stop?.();
    };
  }, [season, pathname]);

  return (
    <div className={`festive-bar festive-bar-${season}`}>
      <div className="festive-bar-inner">
        <p>
          <strong>{greeting}</strong> from {name}
        </p>
      </div>
    </div>
  );
}
