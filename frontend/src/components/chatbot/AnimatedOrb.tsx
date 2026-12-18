import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

export type OrbState = 'idle' | 'listening' | 'thinking' | 'generating' | 'error';

interface AnimatedOrbProps {
  state?: OrbState;
  size?: 'sm' | 'md' | 'lg';
  interactive?: boolean;
}

const SIZE_PX: Record<'sm' | 'md' | 'lg', number> = {
  sm: 32,
  md: 64,
  lg: 118,
};

export function AnimatedOrb({
  state = 'idle',
  size = 'lg',
  interactive = false,
}: AnimatedOrbProps) {
  const px = SIZE_PX[size];
  const { t } = useTranslation();
  const [tilt, setTilt] = useState({ x: 0, y: 0 });

  useEffect(() => {
    if (!interactive) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let rafId = 0;
    const handleMove = (e: MouseEvent) => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const dx = (e.clientX / window.innerWidth - 0.5) * 14;
        const dy = (e.clientY / window.innerHeight - 0.5) * 14;
        setTilt({ x: dx, y: dy });
      });
    };

    window.addEventListener('mousemove', handleMove, { passive: true });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('mousemove', handleMove);
    };
  }, [interactive]);

  return (
    <div
      className="tacit-orb-wrapper"
      aria-label={t('TACIT AI status: {{state}}', { state: t(state) })}
      role="status"
      style={
        interactive
          ? {
              transform: `translate3d(${tilt.x}px, ${tilt.y}px, 0)`,
              transition: 'transform 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
            }
          : undefined
      }
    >
      <div
        className={`tacit-orb state-${state}`}
        style={{ width: px, height: px }}
      />
    </div>
  );
}
