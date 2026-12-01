// Animation helpers. Keyframes live in theme.js; reduced-motion is handled there too.
import { useEffect, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import { ease } from '../theme.js';

// Fades and slides its content in the first time it scrolls into view.
// `delay` (ms) staggers neighbours, e.g. the cards in a row.
export function Reveal({ children, delay = 0, sx, ...props }) {
  const ref = useRef(null);
  const [shown, setShown] = useState(typeof IntersectionObserver === 'undefined');

  useEffect(() => {
    if (shown) return undefined;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setShown(true);
        observer.disconnect();
      }
    }, { rootMargin: '0px 0px -32px 0px' });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [shown]);

  return (
    <Box ref={ref} {...props}
      sx={{
        opacity: shown ? 1 : 0,
        transform: shown ? 'none' : 'translateY(22px)',
        transition: `opacity .55s ease ${delay}ms, transform .6s ${ease} ${delay}ms`,
        ...sx,
      }}>
      {children}
    </Box>
  );
}

// Plays a short entrance whenever `id` changes, e.g. on each new page or tab
export function Enter({ id, children, sx }) {
  return <Box key={id} sx={{ animation: `fadeUp .4s ${ease} both`, ...sx }}>{children}</Box>;
}
