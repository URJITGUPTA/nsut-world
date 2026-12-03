import { useEffect, useMemo, useRef } from 'react';
import type { AvatarConfig } from '@nsut/shared';
import { AV_COLS, AV_H, AV_W, DIR_ROW, buildAvatarSheet } from '../game/art/avatar';

/** Animated avatar preview rendered from the same sprite generator as the game. */
export function AvatarCanvas({
  avatar,
  scale = 6,
  dir = 'down',
  walking = false,
  className = '',
}: {
  avatar: AvatarConfig;
  scale?: number;
  dir?: keyof typeof DIR_ROW;
  walking?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const sheet = useMemo(() => buildAvatarSheet(avatar), [avatar]);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const g = c.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    let frame = 0;
    let raf = 0;
    let last = 0;
    const seq = walking ? [1, 2, 3, 2] : [0, 0, 0, 0, 5, 0];
    const tick = (t: number) => {
      if (t - last > (walking ? 120 : 300)) {
        last = t;
        frame = (frame + 1) % seq.length;
        g.clearRect(0, 0, c.width, c.height);
        g.drawImage(sheet, seq[frame] * AV_W, DIR_ROW[dir] * AV_H, AV_W, AV_H, 0, 0, AV_W * scale, AV_H * scale);
      }
      raf = requestAnimationFrame(tick);
    };
    g.clearRect(0, 0, c.width, c.height);
    g.drawImage(sheet, 0, DIR_ROW[dir] * AV_H, AV_W, AV_H, 0, 0, AV_W * scale, AV_H * scale);
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [sheet, scale, dir, walking]);
  void AV_COLS;
  return <canvas ref={ref} width={AV_W * scale} height={AV_H * scale} className={className} style={{ imageRendering: 'pixelated' }} />;
}
