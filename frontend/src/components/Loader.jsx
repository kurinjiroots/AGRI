// The site's loading signs: a thin progress bar at the top of every page while the server
// is being asked for something, and a leaf-in-a-ring spinner where a page or section is still empty.
import { useEffect, useState, useSyncExternalStore } from 'react';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import BrandIcon from './BrandIcon.jsx';
import { isBusy, onActivity } from '../services/http.js';
import { brand } from '../brand.js';

const SHOW_AFTER = 180; // quick answers never show the bar at all
const STEP_EVERY = 220;

// Creeps towards the end while calls are running, then fills up and fades away
export function TopProgress() {
  const busy = useSyncExternalStore(onActivity, isBusy);
  const [progress, setProgress] = useState(0); // 0 = hidden
  const [fading, setFading] = useState(false);

  useEffect(() => {
    if (busy) {
      setFading(false);
      let trickle;
      const start = setTimeout(() => {
        setProgress((now) => now || 14);
        // Each step covers a part of what is left, so it slows down and never quite arrives
        trickle = setInterval(() => setProgress((now) => now + (92 - now) * 0.14), STEP_EVERY);
      }, SHOW_AFTER);
      return () => { clearTimeout(start); clearInterval(trickle); };
    }
    // Finished: run to the end, fade, and get ready for the next time
    let reset;
    setProgress((now) => {
      if (!now) return 0;
      setFading(true);
      reset = setTimeout(() => { setProgress(0); setFading(false); }, 450);
      return 100;
    });
    return () => clearTimeout(reset);
  }, [busy]);

  return (
    <Box role="progressbar" aria-label="Loading" aria-hidden={!progress} data-top-progress={progress ? 'on' : 'off'}
      sx={{ position: 'fixed', top: 0, left: 0, right: 0, height: 3, zIndex: 3000, pointerEvents: 'none', opacity: progress && !fading ? 1 : 0, transition: 'opacity .35s ease .1s' }}>
      <Box sx={{
        height: '100%', width: `${progress}%`, borderRadius: '0 3px 3px 0',
        background: `linear-gradient(90deg, ${brand.secondary.light} 0%, ${brand.secondary.main} 45%, ${brand.primary.light} 100%)`, boxShadow: `0 0 10px rgba(${brand.rgb.secondary},.7), 0 0 4px rgba(${brand.rgb.primaryLight},.6)`,
        transition: progress ? 'width .3s cubic-bezier(.2,.7,.2,1)' : 'none',
      }} />
    </Box>
  );
}

// A turning ring with the store's leaf breathing inside it
export function Spinner({ size = 56 }) {
  return (
    <Box sx={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <Box component="svg" viewBox="0 0 50 50" sx={{ position: 'absolute', inset: 0, animation: 'spin 1.1s linear infinite' }}>
        <circle cx="25" cy="25" r="21" fill="none" stroke={brand.track} strokeWidth="4" />
        <circle cx="25" cy="25" r="21" fill="none" stroke="url(#loader-ring)" strokeWidth="4" strokeLinecap="round" strokeDasharray="42 132" />
        <defs>
          <linearGradient id="loader-ring" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={brand.primary.main} /><stop offset="1" stopColor={brand.secondary.light} />
          </linearGradient>
        </defs>
      </Box>
      <BrandIcon sx={{ position: 'absolute', inset: 0, m: 'auto', fontSize: size * 0.42, color: 'primary.main', animation: 'breathe 1.6s ease-in-out infinite' }} />
    </Box>
  );
}

// Shown where a page or a section has nothing to show yet. It fades in after a moment,
// so content that arrives straight away is never preceded by a flash of spinner.
export function Loading({ label = 'Loading…', fullPage = false }) {
  return (
    <Stack role="status" spacing={2} data-loading
      sx={{
        alignItems: 'center', justifyContent: 'center', color: 'text.secondary', py: fullPage ? 0 : 8, minHeight: fullPage ? '100vh' : 0,
        animation: `fadeIn .35s ease ${fullPage ? '0s' : '.15s'} both`,
      }}>
      <Spinner size={fullPage ? 72 : 56} />
      <Typography variant="body2" sx={{ fontWeight: 500, letterSpacing: '.02em' }}>{label}</Typography>
    </Stack>
  );
}
