// Search, filters and paging shared by the admin lists
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import InputBase from '@mui/material/InputBase';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TablePagination from '@mui/material/TablePagination';
import Typography from '@mui/material/Typography';
import CloseIcon from '@mui/icons-material/Close';
import InboxOutlinedIcon from '@mui/icons-material/InboxOutlined';
import SearchIcon from '@mui/icons-material/Search';
import SearchOffIcon from '@mui/icons-material/SearchOff';
import { admin, panel } from '../theme.js';
import { formatDate, STATUS_LABELS } from '../utils/format.js';
import { brand } from '../brand.js';

const words = (value) => String(value ?? '').toLowerCase();

// Everything a row can be found by, worked out from the row itself: every text and number in
// it, amounts also as rupees (38500 is found by "385"), and dates also as they are shown
// ("9 Oct 2026"). So any column on screen, and the details behind it, can be searched.
function rowWords(row) {
  const parts = [];
  for (const [key, value] of Object.entries(row || {})) {
    if (value === null || value === undefined || value === '' || /password|token|image/.test(key)) continue;
    if (typeof value === 'number') {
      parts.push(value);
      if (Number.isInteger(value) && value >= 100) parts.push((value / 100).toFixed(2));
    } else if (typeof value === 'string') {
      parts.push(value);
      if (/_at$/.test(key)) parts.push(formatDate(value));
      if (/status|approval/.test(key)) parts.push(STATUS_LABELS[value] || value.replace(/_/g, ' '));
    }
  }
  return parts.join(' ');
}

// Filters `rows` by the search box as it is typed in, and cuts the result into pages.
// Every field of a row is searched. The options are all optional:
//   text(row)  -> more words a row can be found by (e.g. the names of what is inside it)
//   keep(row)  -> extra filters from dropdowns; `resetOn` restarts at page 1 when they change
export function useTable(rows, { text, keep, resetOn = '', pageSize = 10 } = {}) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(pageSize);
  // The list follows the typing without holding the typing up on long lists
  const typed = useDeferredValue(query);

  const filtered = useMemo(() => {
    const terms = words(typed).split(/\s+/).filter(Boolean);
    if (!terms.length && !keep) return rows || [];
    return (rows || []).filter((row) => {
      if (keep && !keep(row)) return false;
      if (!terms.length) return true;
      const found = words(`${rowWords(row)} ${text ? text(row) : ''}`);
      return terms.every((term) => found.includes(term));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, typed, resetOn]);

  // A new search or filter starts again at the first page
  useEffect(() => { setPage(0); }, [query, resetOn, rowsPerPage]);

  const lastPage = Math.max(0, Math.ceil(filtered.length / rowsPerPage) - 1);
  const current = Math.min(page, lastPage);
  const total = (rows || []).length;
  return {
    query, setQuery, filtered, total,
    visible: filtered.slice(current * rowsPerPage, current * rowsPerPage + rowsPerPage),
    pager: { count: filtered.length, page: current, rowsPerPage, onPage: setPage, onRowsPerPage: setRowsPerPage },
    // Everything the search box needs, in one piece: <TableToolbar {...table.search} />
    search: { query, onQuery: setQuery, shown: filtered.length, total },
  };
}

// The strip above a table: a search box across the full width, with any filters (children)
// after it. `shown` and `total` say how many rows the search has left.
export function TableToolbar({ query, onQuery, shown, total, placeholder = 'Search this list…', children }) {
  const counted = query.trim() !== '' && shown !== undefined && total !== undefined;
  return (
    <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} data-table-toolbar
      sx={{ p: 2, alignItems: { md: 'center' }, borderBottom: 1, borderColor: 'divider' }}>
      <Stack direction="row" data-table-search sx={{ alignItems: 'center', flex: 1, minWidth: 0, px: 1.5, height: 44, borderRadius: 2.5, bgcolor: admin.soft, border: 1, borderColor: 'divider',
        transition: 'border-color .2s, box-shadow .2s, background-color .2s', '&:focus-within': { borderColor: 'primary.main', bgcolor: '#fff', boxShadow: `0 0 0 4px rgba(${brand.rgb.primary},.12)` } }}>
        <SearchIcon sx={{ color: 'text.secondary', mr: 1, fontSize: 20 }} />
        <InputBase value={query} onChange={(event) => onQuery(event.target.value)} placeholder={placeholder} sx={{ flex: 1, minWidth: 0, fontSize: '.95rem' }}
          onKeyDown={(event) => { if (event.key === 'Escape') onQuery(''); }}
          inputProps={{ 'aria-label': placeholder, name: 'table_search', autoComplete: 'off' }} />
        {counted && (
          <Typography variant="body2" data-search-count aria-live="polite" sx={{ whiteSpace: 'nowrap', color: shown ? 'text.secondary' : 'error.main', fontWeight: 600, mx: 1 }}>
            {shown} of {total}
          </Typography>
        )}
        {query && <IconButton size="small" aria-label="Clear search" onClick={() => onQuery('')}><CloseIcon fontSize="small" /></IconButton>}
      </Stack>
      {children && <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1.5, flexShrink: 0, '& .MuiTextField-root': { minWidth: 170 } }}>{children}</Stack>}
    </Stack>
  );
}

// Page controls under a table, with "1–10 of 37"
export function Pager({ count, page, rowsPerPage, onPage, onRowsPerPage }) {
  return (
    <TablePagination component="div" count={count} page={page} rowsPerPage={rowsPerPage} rowsPerPageOptions={[5, 10, 25, 50]}
      onPageChange={(event, next) => onPage(next)} onRowsPerPageChange={(event) => onRowsPerPage(Number(event.target.value))}
      sx={{ borderTop: 1, borderColor: 'divider', '& .MuiTablePagination-toolbar': { minHeight: 52 } }} />
  );
}

// Shown where a list has nothing in it yet: an icon, what that means, and what to do next.
// `tone` is 'good' when empty is the aim (nothing waiting), otherwise neutral.
export function AdminEmpty({ icon = <InboxOutlinedIcon />, title, text, action, tone = 'neutral' }) {
  const good = tone === 'good';
  return (
    <Paper data-admin-empty sx={{ ...panel, px: 3, py: { xs: 5, md: 7 }, textAlign: 'center' }}>
      <Stack spacing={1.25} sx={{ alignItems: 'center', maxWidth: 460, mx: 'auto' }}>
        <Box sx={{ display: 'grid', placeItems: 'center', width: 84, height: 84, borderRadius: '50%', mb: 0.5, color: good ? '#15803d' : 'primary.main', bgcolor: good ? '#dcfce7' : brand.tint,
          boxShadow: `0 0 0 10px ${good ? 'rgba(220,252,231,.45)' : 'rgba(223,243,240,.5)'}`, '& svg': { fontSize: 40 } }}>
          {icon}
        </Box>
        <Typography variant="h2" sx={{ fontSize: '1.25rem', pt: 1 }}>{title}</Typography>
        {text && <Typography color="text.secondary">{text}</Typography>}
        {action && <Stack direction="row" sx={{ flexWrap: 'wrap', justifyContent: 'center', gap: 1.25, pt: 1 }}>{action}</Stack>}
      </Stack>
    </Paper>
  );
}

// Shown in place of the rows when the search or filters match nothing
export function NoMatches({ onClear }) {
  return (
    <Stack spacing={1} sx={{ alignItems: 'center', py: 6, color: 'text.secondary' }}>
      <SearchOffIcon sx={{ fontSize: 40, opacity: 0.6 }} />
      <Typography>Nothing matches your search.</Typography>
      {onClear && <Box component="button" type="button" onClick={onClear} sx={{ border: 0, background: 'none', color: 'primary.main', fontWeight: 600, cursor: 'pointer', font: 'inherit' }}>Clear search and filters</Box>}
    </Stack>
  );
}
