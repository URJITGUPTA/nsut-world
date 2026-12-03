/**
 * Tiny pixel icons defined as character grids so HUD iconography matches
 * the game's pixel art (no emoji, no icon fonts).
 */
const ICONS: Record<string, { grid: string[]; pal: Record<string, string> }> = {
  sun: {
    grid: ['...y....', '.y.yy.y.', '..yYYy..', 'yyYYYYyy', '..yYYy..', '.y.yy.y.', '...y....', '........'],
    pal: { y: '#e0a82e', Y: '#f6cc6a' },
  },
  cloud: {
    grid: ['........', '..ww....', '.wWWww..', 'wWWWWWw.', 'wwwwwwww', '.gggggg.', '........', '........'],
    pal: { w: '#d8dde3', W: '#f4f6f8', g: '#9aa3ad' },
  },
  rain: {
    grid: ['..ww....', '.wWWww..', 'wWWWWWw.', 'wwwwwwww', '.b..b...', 'b..b..b.', '..b..b..', '.b....b.'],
    pal: { w: '#b8c0ca', W: '#dfe4ea', b: '#4aa3d8' },
  },
  storm: {
    grid: ['..gg....', '.gGGgg..', 'gGGGGGg.', 'gggggggg', '..yy.b..', '.yy..b..', '..y.b...', '.y......'],
    pal: { g: '#6b7380', G: '#8a93a0', y: '#f6cc6a', b: '#4aa3d8' },
  },
  moon: {
    grid: ['..mmm...', '.mMm....', 'mMm.....', 'mMm.....', 'mMm...m.', '.mMmmMm.', '..mmmm..', '........'],
    pal: { m: '#c9c3e6', M: '#f1edff' },
  },
  people: {
    grid: ['.c...c..', 'ccc.ccc.', '.c...c..', 'sss.sss.', 'sss.sss.', '.s...s..', '.s...s..', '........'],
    pal: { c: '#f6cc6a', s: '#fbf6e8' },
  },
  chat: {
    grid: ['wwwwwww.', 'w.....w.', 'w.d.d.w.', 'w.....w.', 'wwwwwww.', '.ww.....', '.w......', '........'],
    pal: { w: '#fbf6e8', d: '#e0a82e' },
  },
  gear: {
    grid: ['........', '.wwwwww.', '.wwwwww.', '........', '.wwwwww.', '.wwwwww.', '........', '........'],
    pal: { w: '#fbf6e8' },
  },
  map: {
    grid: ['gg.bb.gg', 'g.bbbb.g', '.bbppbb.', 'bbpppbbb', 'bbbppbb.', '.bbbbb.g', 'g.bbb.gg', '........'],
    pal: { g: '#6fa64c', b: '#dccaa4', p: '#7a1f2e' },
  },
  pin: {
    grid: ['..yyy...', '.yYYYy..', '.yYmYy..', '.yYYYy..', '..yyy...', '...y....', '...y....', '........'],
    pal: { y: '#e0a82e', Y: '#f6cc6a', m: '#7a1f2e' },
  },
};

export function PixelIcon({ name, size = 16, className = '' }: { name: keyof typeof ICONS | string; size?: number; className?: string }) {
  const icon = ICONS[name];
  if (!icon) return null;
  return (
    <svg width={size} height={size} viewBox="0 0 8 8" shapeRendering="crispEdges" className={className} aria-hidden>
      {icon.grid.flatMap((row, y) =>
        [...row].map((ch, x) => (icon.pal[ch] ? <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={icon.pal[ch]} /> : null)),
      )}
    </svg>
  );
}
