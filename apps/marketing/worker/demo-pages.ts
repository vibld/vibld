const DEMO_DIRS = ['/layers', '/figures'] as const;

/**
 * A layer's reference page (app/layers.ts, D101) or a figure template's
 * figure (app/figures.ts, D247): a demonstration of a made-up business,
 * served as it is, so it says nothing about vibld and is kept out of search
 * results. Its page on /templates is indexed as usual.
 */
export function isDemoPage(pathname: string): boolean {
  return DEMO_DIRS.some(
    (dir) => pathname === dir || pathname.startsWith(`${dir}/`),
  );
}
