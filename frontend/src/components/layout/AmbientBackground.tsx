import { useEffect, useState } from 'react';

export function AmbientBackground() {
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [cursor, setCursor] = useState({ x: 50, y: 35 });

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (media.matches) return;

    let rafId = 0;
    const handleMove = (e: MouseEvent) => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const nx = (e.clientX / window.innerWidth - 0.5) * 24;
        const ny = (e.clientY / window.innerHeight - 0.5) * 24;
        const px = (e.clientX / window.innerWidth) * 100;
        const py = (e.clientY / window.innerHeight) * 100;
        setOffset({ x: nx, y: ny });
        setCursor({ x: px, y: py });
      });
    };

    window.addEventListener('mousemove', handleMove, { passive: true });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('mousemove', handleMove);
    };
  }, []);

  return (
    <div className="ambient-bg" aria-hidden="true">
      <div
        className="ambient-orb ambient-orb-violet"
        style={{ transform: `translate3d(${offset.x}px, ${offset.y}px, 0)` }}
      />
      <div
        className="ambient-orb ambient-orb-cyan"
        style={{ transform: `translate3d(${-offset.x * 0.7}px, ${-offset.y * 0.7}px, 0)` }}
      />
      <div
        className="ambient-cursor-glow"
        style={{
          background: `radial-gradient(520px circle at ${cursor.x}% ${cursor.y}%, rgba(124, 58, 237, 0.14), rgba(56, 189, 248, 0.06) 40%, transparent 70%)`,
        }}
      />
      <div
        className="ambient-grid"
        style={{
          transform: `translate3d(${offset.x * 0.35}px, ${offset.y * 0.35}px, 0)`,
        }}
      />
    </div>
  );
}
