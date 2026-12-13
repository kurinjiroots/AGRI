// The parts of the frame the admin and seller panels share ("Deep brand", theme.js): the links of
// the dark side menu, the bar of tabs along the bottom of phones, and the look of the cards and
// tables inside the workspace
import { Link as RouterLink, useLocation } from 'react-router';
import Badge from '@mui/material/Badge';
import Box from '@mui/material/Box';
import Tooltip from '@mui/material/Tooltip';
import MoreHorizIcon from '@mui/icons-material/MoreHoriz';
import { admin as look } from '../theme.js';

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
  '& .MuiTableHead-root .MuiTableCell-root': { bgcolor: look.thead, color: look.muted, borderBottom: `1px solid ${look.rowLine}`, py: 1.25 },
  '& .MuiTableBody-root .MuiTableCell-root': { borderColor: look.rowLine },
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
