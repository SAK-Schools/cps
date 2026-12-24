import { headers } from 'next/headers';
import { FestiveEffects } from '@/components/FestiveEffects';
import { festiveGreeting, festiveSeason } from '@/lib/festive';

/**
 * The festive greeting line and its effects. Outside the season nothing is
 * rendered and nothing is loaded. The line is part of the first response, so it
 * never pushes the page down.
 */
export async function Festive({ name }: { name: string }) {
  const season = festiveSeason((await headers()).get('x-festive'));
  if (!season) return null;

  return (
    <>
      <link rel="stylesheet" href="/festive/festive.css" precedence="default" />
      <FestiveEffects season={season} greeting={festiveGreeting(season)} name={name} />
    </>
  );
}
