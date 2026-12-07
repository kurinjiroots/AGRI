import { createTheme } from '@mui/material/styles';
import { brand } from './brand.js';

// The shop's colours, fonts and shapes come from brand.js (Agro's in the admin and seller panels)
const { rgb } = brand;

// Soft layered shadows used for cards at rest and when lifted on hover
export const shadows = {
  soft: `0 1px 2px rgba(${rgb.shadow},.04), 0 6px 20px rgba(${rgb.shadow},.05)`,
  lifted: `0 4px 10px rgba(${rgb.shadow},.06), 0 18px 40px rgba(${rgb.shadow},.14)`,
};

export const ease = 'cubic-bezier(.2,.7,.2,1)';

// Headings use the shop's display face (Agro: a rounded sans-serif, Kurinji Roots: a soft serif);
// body text stays in Roboto
export const displayFont = brand.fonts.display;

export const theme = createTheme({
  palette: {
    primary: { main: brand.primary.main, dark: brand.primary.dark, light: brand.primary.light, contrastText: brand.primary.contrastText },
    secondary: brand.secondary,
    background: { default: brand.bg, paper: brand.paper },
    text: { primary: brand.ink, secondary: brand.muted },
    divider: brand.line,
  },
  shape: { borderRadius: 8 },
  typography: {
    fontFamily: brand.fonts.body,
    h1: { fontFamily: displayFont, fontSize: 'clamp(1.6rem, 1.2rem + 1.6vw, 2.1rem)', fontWeight: brand.fonts.headingWeight, lineHeight: 1.2, letterSpacing: brand.fonts.headingSpacing },
    h2: { fontFamily: displayFont, fontSize: '1.35rem', fontWeight: 700, lineHeight: 1.25, letterSpacing: '-.01em' },
    h3: { fontFamily: displayFont, fontSize: '1.05rem', fontWeight: 700, lineHeight: 1.3 },
    button: { fontFamily: brand.fonts.button, textTransform: 'none', fontWeight: 700 },
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        // Animations used across the site (see components/motion.jsx)
        '@keyframes fadeUp': { from: { opacity: 0, transform: 'translateY(16px)' }, to: { opacity: 1, transform: 'none' } },
        // Starts half visible so swapping one list for another blends instead of blinking
        '@keyframes settle': { from: { opacity: 0.45, transform: 'translateY(6px)' }, to: { opacity: 1, transform: 'none' } },
        '@keyframes fadeIn': { from: { opacity: 0 }, to: { opacity: 1 } },
        // The loader (components/Loader.jsx)
        '@keyframes spin': { to: { transform: 'rotate(360deg)' } },
        '@keyframes breathe': { '0%, 100%': { transform: 'scale(.88)', opacity: 0.75 }, '50%': { transform: 'scale(1.08)', opacity: 1 } },
        '@keyframes pop': { '0%': { transform: 'scale(1) translate(50%, -50%)' }, '45%': { transform: 'scale(1.45) translate(50%, -50%)' }, '100%': { transform: 'scale(1) translate(50%, -50%)' } },
        '@keyframes heart': { '0%': { transform: 'scale(.6)' }, '55%': { transform: 'scale(1.3)' }, '100%': { transform: 'scale(1)' } },
        '@keyframes float': { '0%, 100%': { transform: 'translateY(0) rotate(0deg)' }, '50%': { transform: 'translateY(-14px) rotate(4deg)' } },
        '@keyframes gradientShift': { '0%, 100%': { backgroundPosition: '0% 50%' }, '50%': { backgroundPosition: '100% 50%' } },
        '::selection': { background: brand.selection },
        // SweetAlert popups (utils/alerts.js): above Material UI dialogs, and in the site's font and shape
        '.swal2-container.app-alert': { zIndex: 2000 },
        '.app-alert .swal2-popup': { fontFamily: brand.fonts.body, borderRadius: 16 },
        '.app-alert .swal2-title': { color: brand.ink, fontSize: '1.35rem', fontFamily: displayFont },
        '.app-alert .swal2-html-container': { color: brand.muted },
        '.app-alert .swal2-styled': { borderRadius: brand.buttonRadius, fontWeight: 600, padding: '10px 22px' },
        // The small notes in the corner: the body font, a coloured edge for their kind, and long
        // words (an email address) wrapped instead of scrolling
        '.app-alert .swal2-popup.swal2-toast': {
          width: 'min(380px, calc(100vw - 24px))', padding: '12px 16px 12px 14px', borderRadius: 14, overflow: 'hidden',
          borderLeft: `5px solid ${brand.primary.main}`, boxShadow: `0 14px 34px rgba(${rgb.shadow},.2)`, alignItems: 'center',
        },
        '.app-alert .swal2-toast.swal2-icon-success': { borderLeftColor: '#2e7d32' },
        '.app-alert .swal2-toast.swal2-icon-error': { borderLeftColor: '#c62828' },
        '.app-alert .swal2-toast.swal2-icon-warning': { borderLeftColor: '#ed6c02' },
        '.app-alert .swal2-toast .swal2-title': {
          fontFamily: brand.fonts.body, fontSize: '.95rem', fontWeight: 700, lineHeight: 1.4, color: brand.ink, margin: '0 0 0 12px', padding: 0, overflowWrap: 'anywhere',
        },
        '.app-alert .swal2-toast .swal2-html-container': { fontSize: '.86rem', lineHeight: 1.45, margin: '3px 0 0 12px', padding: 0, overflowWrap: 'anywhere', textAlign: 'left' },
        '.app-alert .swal2-toast .swal2-icon': { margin: 0 },
        '.app-alert .swal2-toast .swal2-timer-progress-bar': { background: `rgba(${rgb.primary},.35)` },
        // People who ask their device for less motion get the same pages without the movement
        '@media (prefers-reduced-motion: reduce)': {
          '*, *::before, *::after': {
            animationDuration: '0.01ms !important',
            animationIterationCount: '1 !important',
            transitionDuration: '0.01ms !important',
          },
        },
      },
    },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: {
          borderRadius: brand.buttonRadius,
          transition: `transform .15s ${ease}, box-shadow .2s, background-color .2s, border-color .2s, color .2s`,
          '&:active': { transform: 'scale(.97)' },
        },
        sizeLarge: { padding: '11px 24px' },
        containedPrimary: {
          backgroundImage: `linear-gradient(135deg, ${brand.primary.main} 0%, ${brand.primary.mid} 100%)`,
          '&:hover': { boxShadow: `0 8px 20px rgba(${rgb.primary},.32)`, transform: 'translateY(-1px)' },
          '&.Mui-disabled': { backgroundImage: 'none' },
        },
        containedSecondary: {
          backgroundImage: `linear-gradient(135deg, ${brand.secondary.main} 0%, ${brand.secondary.light} 100%)`,
          '&:hover': { boxShadow: `0 8px 20px rgba(${rgb.secondary},.36)`, transform: 'translateY(-1px)' },
        },
      },
    },
    MuiPaper: { defaultProps: { elevation: 0 }, styleOverrides: { root: { backgroundImage: 'none' } } },
    MuiCard: { defaultProps: { variant: 'outlined' } },
    MuiTextField: { defaultProps: { size: 'small', fullWidth: true } },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          transition: 'box-shadow .2s',
          '&.Mui-focused': { boxShadow: `0 0 0 4px rgba(${rgb.primary},.12)` },
          '&.Mui-focused.Mui-error': { boxShadow: '0 0 0 4px rgba(211,47,47,.12)' },
        },
      },
    },
    MuiChip: { styleOverrides: { root: { fontWeight: 500, transition: 'background-color .2s, border-color .2s, color .2s, transform .15s' } } },
    MuiIconButton: { styleOverrides: { root: { transition: `transform .15s ${ease}, background-color .2s`, '&:active': { transform: 'scale(.92)' } } } },
    MuiListItemButton: { styleOverrides: { root: { transition: 'background-color .2s, color .2s, padding-left .2s' } } },
    MuiTableRow: { styleOverrides: { root: { transition: 'background-color .15s' } } },
    MuiTableCell: {
      styleOverrides: {
        head: { fontWeight: 600, fontSize: '.78rem', textTransform: 'uppercase', letterSpacing: '.04em', color: brand.muted, whiteSpace: 'nowrap' },
      },
    },
    MuiAlert: { styleOverrides: { root: { borderRadius: 12 } } },
  },
});

// The admin panel has its own cooler look on top of the same brand colours
export const admin = {
  ink: '#0f172a', // sidebar and headings
  ink2: '#1e293b',
  muted: '#64748b',
  line: '#e5e9f0',
  canvas: '#f3f5f9',
  soft: '#f8fafc',
  shadow: '0 1px 2px rgba(15,23,42,.04)',
  shadowLifted: '0 4px 10px rgba(15,23,42,.06), 0 18px 40px rgba(15,23,42,.12)',
};

export const adminTheme = createTheme(theme, {
  palette: {
    background: { default: admin.canvas, paper: '#fff' },
    text: { primary: admin.ink, secondary: admin.muted },
    divider: admin.line,
  },
  typography: {
    h1: { fontSize: '1.55rem', letterSpacing: '-.02em' },
    h2: { fontSize: '1.12rem', letterSpacing: '-.01em' },
    h3: { fontSize: '1rem' },
  },
  components: {
    // Delete and remove icons stay grey until pointed at, so lists aren't a column of red
    MuiIconButton: { styleOverrides: { colorError: { color: admin.muted, '&:hover': { color: '#d32f2f', backgroundColor: 'rgba(211,47,47,.06)' } } } },
  },
});

// Shared look for the bordered white panels used across the site
// (Kurinji Roots' boutique look keeps them flat: a hairline, no shadow)
export const panel = { border: 1, borderColor: 'divider', borderRadius: 2, bgcolor: 'background.paper', boxShadow: brand.style === 'boutique' ? 'none' : shadows.soft };

// Adds a lift on hover to anything clickable that looks like a card
export const hoverLift = {
  transition: `transform .25s ${ease}, box-shadow .25s, border-color .25s`,
  '&:hover': { transform: 'translateY(-4px)', boxShadow: shadows.lifted, borderColor: 'primary.light' },
};
