// The parts of the frame the admin and seller panels share ("Deep brand", theme.js): the links of
// the dark side menu, the bar of tabs along the bottom of phones, the look of the cards and
// tables inside the workspace, and the sign-in page
import { Link as RouterLink, useLocation } from 'react-router';
import Badge from '@mui/material/Badge';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import CheckIcon from '@mui/icons-material/Check';
import MoreHorizIcon from '@mui/icons-material/MoreHoriz';
import { LogoMark } from '../components/Logo.jsx';
import { admin as look, displayFont, ease } from '../theme.js';

export const isActive = (item, pathname) => (item.exact ? pathname === item.to : pathname.startsWith(item.to));

// A thin scrollbar that blends into the dark side menu, shown only when the menu is taller than the window
export const darkScroll = {
  scrollbarWidth: 'thin', scrollbarColor: 'rgba(255,255,255,.18) transparent',
  '&::-webkit-scrollbar': { width: 6 },
  '&::-webkit-scrollbar-track': { background: 'transparent' },
  '&::-webkit-scrollbar-thumb': { background: 'rgba(255,255,255,.18)', borderRadius: 3 },
  '&::-webkit-scrollbar-thumb:hover': { background: 'rgba(255,255,255,.32)' },
};

// The count on a menu item or tab, in the shop's accent colour
const countBadge = { bgcolor: look.accent, color: look.accentInk, fontWeight: 700 };

// One link of the dark side menu: the page you are on is lit, with its icon in the accent colour.
// `count` shows on the right (or on the icon, when `compact` shows icons only, with the name as a tooltip).
export function SideLink({ item, active, count = 0, compact = false }) {
  const link = (
    <Box component={RouterLink} to={item.to} aria-current={active ? 'page' : undefined} aria-label={item.label}
      sx={{
        display: 'flex', alignItems: 'center', gap: 1.4, height: 36, px: compact ? 0 : 1.25, mb: 0.25, borderRadius: '9px', textDecoration: 'none',
        justifyContent: compact ? 'center' : 'flex-start', fontWeight: active ? 600 : 500, fontSize: '.86rem',
        color: active ? '#fff' : look.sideInk, transition: 'background-color .15s, color .15s',
        ...(active
          ? { bgcolor: 'rgba(255,255,255,.09)', boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.07)' }
          : { '&:hover': { bgcolor: 'rgba(255,255,255,.05)', color: '#fff' } }),
        '& svg': { fontSize: 19, flexShrink: 0, color: active ? look.accent : 'inherit' },
      }}>
      {compact ? <Badge badgeContent={count} overlap="circular" sx={{ '& .MuiBadge-badge': countBadge }}>{item.icon}</Badge> : item.icon}
      {!compact && <Box component="span" sx={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.label}</Box>}
      {!compact && count > 0 && (
        <Box component="span" data-menu-count sx={{ minWidth: 20, height: 20, px: 0.75, borderRadius: 99, display: 'grid', placeItems: 'center', fontSize: '.7rem', ...countBadge }}>{count}</Box>
      )}
    </Box>
  );
  return compact ? <Tooltip title={item.label} placement="right" arrow>{link}</Tooltip> : link;
}

// The bar of tabs along the bottom of phones and tablets. `tabs`: { to, label, icon, exact, badge }
// (badge names a figure in `counts`). `onMore` adds a last tab that opens the whole menu.
export function TabBar({ tabs, counts, onMore, label }) {
  const { pathname } = useLocation();
  const tab = (active, content, props) => (
    <Box {...props} aria-current={active ? 'page' : undefined}
      sx={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 0.25, height: '100%', border: 0, p: 0, background: 'none', cursor: 'pointer',
        textDecoration: 'none', font: 'inherit', fontSize: '.7rem', fontWeight: active ? 700 : 500, color: active ? 'primary.dark' : 'text.secondary', position: 'relative',
        '& svg': { fontSize: 22 }, ...(active && { '&::before': { content: '""', position: 'absolute', top: 0, left: '28%', right: '28%', height: 2.5, borderRadius: 2, bgcolor: 'primary.dark' } }) }}>
      {content}
    </Box>
  );
  return (
    <Box component="nav" aria-label={label} data-tab-bar
      sx={{ display: { xs: 'flex', md: 'none' }, position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 1100, height: 62, pb: 'env(safe-area-inset-bottom)', boxSizing: 'content-box',
        bgcolor: 'rgba(255,255,255,.96)', backdropFilter: 'blur(12px)', borderTop: 1, borderColor: 'divider' }}>
      {tabs.map((item) => {
        const count = item.badge ? counts?.[item.badge] || 0 : 0;
        return (
          <Box key={item.to} sx={{ flex: 1, minWidth: 0 }}>
            {tab(isActive(item, pathname), (
              <>
                <Badge badgeContent={count} max={99} sx={{ '& .MuiBadge-badge': { ...countBadge, fontSize: '.65rem', height: 17, minWidth: 17 } }}>{item.icon}</Badge>
                <span>{item.label}</span>
              </>
            ), { component: RouterLink, to: item.to })}
          </Box>
        );
      })}
      {onMore && (
        <Box sx={{ flex: 1, minWidth: 0 }}>
          {tab(false, <><MoreHorizIcon /><span>More</span></>, { component: 'button', type: 'button', onClick: onMore, 'aria-label': 'All sections' })}
        </Box>
      )}
    </Box>
  );
}

// The look of cards and tables everywhere inside a panel's workspace
export const workspace = {
  '& .MuiPaper-root:not(.MuiAlert-root)': { borderRadius: look.radius, borderColor: look.line, boxShadow: look.shadow },
  // Every table's column names on a rounded bar tinted with the shop's colour ("H · Material You",
  // the tables' look picked on 31 Dec 2026; the lists' own sheet: TablePanel)
  '& .MuiTable-root': { borderCollapse: 'separate', borderSpacing: 0 },
  '& .MuiTableHead-root .MuiTableCell-root': { bgcolor: (t) => alpha(t.palette.primary.main, 0.13), color: (t) => t.palette.primary.dark, fontWeight: 600, border: 0, py: 1.1 },
  '& .MuiTableHead-root .MuiTableCell-root:first-of-type': { borderTopLeftRadius: 12, borderBottomLeftRadius: 12 },
  '& .MuiTableHead-root .MuiTableCell-root:last-of-type': { borderTopRightRadius: 12, borderBottomRightRadius: 12 },
  '& .MuiTableBody-root .MuiTableCell-root': { borderColor: (t) => alpha(t.palette.primary.main, 0.1) },
  '& .MuiTableBody-root .MuiTableRow-hover:hover': { bgcolor: `${look.thead} !important` },
  '& .MuiOutlinedInput-root': { bgcolor: '#fff' },
};

// The workspace's padding: room at the bottom of phones for the bar of tabs
export const workspacePadding = { px: { xs: 2, sm: 3, lg: 4 }, pt: { xs: 2, sm: 3, lg: 3.5 }, pb: { xs: 12, md: 5 } };

// The top bar over the workspace: white, a hairline under it, staying in place on scrolling
export const topBar = {
  position: 'sticky', top: 0, zIndex: 1100, minHeight: 72, display: 'flex', alignItems: 'center', gap: { xs: 1, sm: 1.5 }, px: { xs: 1.5, sm: 3, lg: 4 },
  bgcolor: 'rgba(255,255,255,.94)', backdropFilter: 'blur(12px)', borderBottom: 1, borderColor: 'divider',
};

// ---- The sign-in pages of both panels ----

// The shop's deep colour, lit by a soft glow of its accent colour
const deep = `radial-gradient(640px 420px at 88% 0%, ${alpha(look.accent, 0.2)}, transparent 62%), radial-gradient(520px 520px at 0% 100%, rgba(255,255,255,.06), transparent 60%), ${look.side}`;
// A faint grid of dots over the deep colour, fading out downwards
const dots = {
  position: 'absolute', inset: 0, pointerEvents: 'none',
  backgroundImage: 'radial-gradient(rgba(255,255,255,.09) 1px, transparent 1px)', backgroundSize: '22px 22px',
  maskImage: 'linear-gradient(180deg, #000 0%, transparent 75%)', WebkitMaskImage: 'linear-gradient(180deg, #000 0%, transparent 75%)',
};

// The shop's mark and name, in white on the deep colour
function SignInBrand({ art, name, role, size = 40 }) {
  return (
    <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minWidth: 0, position: 'relative' }}>
      <LogoMark size={size} art={art} label={name} />
      <Box sx={{ minWidth: 0 }}>
        <Typography noWrap sx={{ fontFamily: displayFont, fontWeight: 700, fontSize: size > 40 ? '1.12rem' : '1rem', lineHeight: 1.25, color: '#fff' }}>{name}</Typography>
        <Typography sx={{ fontSize: '.76rem', lineHeight: 1.35, color: look.sideMuted }}>{role}</Typography>
      </Box>
    </Stack>
  );
}

// The frame of a panel's sign-in page (and of asking for and setting a new password), split in two:
// the shop's deep colour on the left with its mark and name, `headline` and `points` saying what
// the panel is for and `footnote` at the bottom; the form on white on the right, with `footer`
// under it (a link back to the shop). Phones and tablets get a deep strip across the top with the
// mark and name, and the form under it. The rest of the props go to the <form>.
export function SignInShell({ art, name, role, headline, points = [], footnote, footer, children, ...form }) {
  const brandProps = { art, name, role };
  return (
    <Box sx={{ minHeight: '100vh', display: 'grid', gridTemplateColumns: { md: 'minmax(0, 1.05fr) minmax(0, 1fr)' }, bgcolor: '#fff' }}>
      <Box sx={{ display: { xs: 'none', md: 'flex' }, flexDirection: 'column', justifyContent: 'space-between', gap: 6, p: { md: 6, lg: 8 }, position: 'relative', overflow: 'hidden', background: deep }}>
        <Box sx={dots} />
        <SignInBrand {...brandProps} size={44} />
        <Box sx={{ position: 'relative', maxWidth: 470 }}>
          <Typography component="p" sx={{ fontFamily: displayFont, fontWeight: 600, fontSize: { md: '2.1rem', lg: '2.55rem' }, lineHeight: 1.15, letterSpacing: '-.02em', color: '#fff', mb: 3.5 }}>{headline}</Typography>
          <Stack spacing={1.75}>
            {points.map((point) => (
              <Stack key={point} direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
                <Box sx={{ width: 28, height: 28, flexShrink: 0, borderRadius: '50%', display: 'grid', placeItems: 'center', bgcolor: alpha(look.accent, 0.16), color: look.accent }}>
                  <CheckIcon sx={{ fontSize: 17 }} />
                </Box>
                <Typography sx={{ color: look.sideInk, fontSize: '1rem' }}>{point}</Typography>
              </Stack>
            ))}
          </Stack>
        </Box>
        <Typography sx={{ position: 'relative', fontSize: '.8rem', color: look.sideMuted }}>{footnote}</Typography>
      </Box>
      <Box sx={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <Box sx={{ display: { md: 'none' }, position: 'relative', overflow: 'hidden', background: deep, px: { xs: 2.5, sm: 4 }, py: 2.25 }}>
          <Box sx={dots} />
          <SignInBrand {...brandProps} size={38} />
        </Box>
        {/* Centred beside the deep half; on phones and tablets near the top, under the strip */}
        <Box sx={{ flex: 1, display: 'grid', placeItems: { xs: 'start center', md: 'center' }, px: { xs: 2.5, sm: 5 }, pt: { xs: 4.5, sm: 8, md: 6 }, pb: { xs: 5, md: 6 } }}>
          <Box sx={{ width: '100%', maxWidth: 400 }}>
            <Box component="form" {...form} sx={{ animation: `fadeUp .6s ${ease} both` }}>{children}</Box>
            {footer && <Box sx={{ mt: 3, textAlign: 'center', color: look.muted, fontSize: '.875rem' }}>{footer}</Box>}
          </Box>
        </Box>
      </Box>
    </Box>
  );
}
