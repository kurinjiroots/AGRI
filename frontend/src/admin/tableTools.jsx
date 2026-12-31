// Search, filters and pages for the admin and seller lists. Lists of data are searched by the
// server (useServerTable); useTable only cuts a short list that is already loaded into pages.
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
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
import { Link as RouterLink } from 'react-router';
import { admin, ease, panel } from '../theme.js';
import { formatDate, STATUS_LABELS } from '../utils/format.js';
import { brand } from '../brand.js';
import { everyRow } from '../utils/report.js';
import { ExportButton } from './ExportMenu.jsx';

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

// A list whose search, filters and pages are all done by the server. `load` is a service call
// (a function that stays the same, e.g. adminService.listOrders) that is given
// { ...filters, q, page, limit } and answers with one page: { rows, total, all, page, limit },
// where `total` is how many match the search and filters and `all` how many there are without
// the search (and the filters the server counts as a search). The page is asked for again when
// the search changes (once typing pauses), when a filter, the page or the page size changes,
// and on reload(). A new search or filter starts again at the first page.
export function useServerTable(load, { filters = {}, pageSize = 10 } = {}) {
  const [query, setQuery] = useState('');
  const [typed, setTyped] = useState('');
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(pageSize);
  const [result, setResult] = useState({ data: null, error: null, loading: true });
  const [version, setVersion] = useState(0);

  // Asks once the typing pauses, not at every key; clearing the box asks at once
  useEffect(() => {
    const searched = query.trim();
    const wait = setTimeout(() => setTyped(searched), searched ? 300 : 0);
    return () => clearTimeout(wait);
  }, [query]);

  const asked = `${JSON.stringify(filters)}|${typed}|${rowsPerPage}`;
  const [lastAsked, setLastAsked] = useState(asked);
  if (asked !== lastAsked) {
    setLastAsked(asked);
    setPage(0);
  }

  useEffect(() => {
    let current = true;
    setResult((before) => ({ ...before, loading: true }));
    load({ ...filters, q: typed, page, limit: rowsPerPage })
      .then((data) => { if (current) setResult({ data, error: null, loading: false }); })
      .catch((error) => { if (current) setResult((before) => ({ ...before, error, loading: false })); });
    return () => { current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, asked, page, version]);

  // The server gives the last page there is when asked for one past the end (after a delete)
  const { data, error, loading } = result;
  useEffect(() => {
    if (data && data.page !== undefined && data.page !== page) setPage(data.page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const total = data ? data.total : 0;
  const all = data ? data.all ?? data.total : 0;
  const busy = loading || query.trim() !== typed;
  return {
    data, error, busy, query, setQuery,
    // null until the first page has come
    rows: data ? data.rows : null,
    total, all,
    reload: () => setVersion((n) => n + 1),
    // Every row the search and filters leave, not only this page: for downloading the list
    everyRow: (more = {}) => everyRow(load, { ...filters, q: typed, ...more }),
    pager: { count: total, page: data && data.page !== undefined ? data.page : page, rowsPerPage, onPage: setPage, onRowsPerPage: setRowsPerPage },
    // Everything the search box needs, in one piece: <TableToolbar {...table.search} />
    search: { query, onQuery: setQuery, shown: total, total: all, busy },
  };
}

// The strip above a table: a search box across the full width, with any filters (children)
// after it. `shown` and `total` say how many rows the search has left; `busy` that the
// server is being asked. `download` adds the Download button (Excel or PDF): an async function
// giving the report of what the list shows (ExportMenu.jsx); the search typed is noted on it.
// `dates`: the list's date chips (PeriodFilter), on a row of their own under the search
export function TableToolbar({ query, onQuery, shown, total, busy = false, placeholder = 'Search this list…', download = null, dates = null, children }) {
  const counted = query.trim() !== '' && shown !== undefined && total !== undefined && !busy;
  const searched = query.trim();
  const report = download && (async () => {
    const spec = await download();
    return searched ? { ...spec, subtitle: [spec.subtitle, `Search: “${searched}”`].filter(Boolean).join(' · ') } : spec;
  });
  return (
    <Box data-table-toolbar sx={{ p: 2, borderBottom: 1, borderColor: 'divider' }}>
    <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ alignItems: { md: 'center' } }}>
      <Stack direction="row" data-table-search sx={{ alignItems: 'center', flex: 1, minWidth: 0, px: 2, height: 42, borderRadius: 99, bgcolor: admin.soft, border: 1, borderColor: 'transparent',
        transition: 'border-color .2s, box-shadow .2s, background-color .2s', '&:focus-within': { borderColor: 'primary.main', bgcolor: '#fff', boxShadow: `0 0 0 4px rgba(${brand.rgb.primary},.12)` } }}>
        <SearchIcon sx={{ color: 'text.secondary', mr: 1, fontSize: 20 }} />
        <InputBase value={query} onChange={(event) => onQuery(event.target.value)} placeholder={placeholder} sx={{ flex: 1, minWidth: 0, fontSize: '.95rem' }}
          onKeyDown={(event) => { if (event.key === 'Escape') onQuery(''); }}
          inputProps={{ 'aria-label': placeholder, name: 'table_search', autoComplete: 'off' }} />
        {busy && query.trim() !== '' && <CircularProgress size={16} thickness={5} aria-label="Searching" data-searching sx={{ mx: 1, flexShrink: 0 }} />}
        {counted && (
          <Typography variant="body2" data-search-count aria-live="polite" sx={{ whiteSpace: 'nowrap', color: shown ? 'text.secondary' : 'error.main', fontWeight: 600, mx: 1 }}>
            {shown} of {total}
          </Typography>
        )}
        {query && <IconButton size="small" aria-label="Clear search" onClick={() => onQuery('')}><CloseIcon fontSize="small" /></IconButton>}
      </Stack>
      {(children || report) && (
        <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1.5, flexShrink: 0, alignItems: 'center', '& .MuiTextField-root': { minWidth: 170 }, '& .MuiOutlinedInput-root': { borderRadius: 99 },
          '& .MuiButton-outlined': { borderRadius: 99, bgcolor: admin.well, borderColor: 'transparent', '&:hover': { borderColor: 'primary.main' } } }}>
          {children}
          {report && <ExportButton report={report} disabled={shown === 0} />}
        </Stack>
      )}
    </Stack>
    {dates && <Box data-table-dates sx={{ mt: 1.5 }}>{dates}</Box>}
    </Box>
  );
}

// Page controls under a table, with "1–10 of 37"
export function Pager({ count, page, rowsPerPage, onPage, onRowsPerPage }) {
  return (
    <TablePagination component="div" count={count} page={page} rowsPerPage={rowsPerPage} rowsPerPageOptions={[5, 10, 25, 50]}
      onPageChange={(event, next) => onPage(next)} onRowsPerPageChange={(event) => onRowsPerPage(Number(event.target.value))}
      sx={{ borderTop: 1, borderColor: 'divider', '& .MuiTablePagination-toolbar': { minHeight: 52, pl: { xs: 1.5, sm: 2 } },
        '& .MuiTablePagination-selectLabel, & .MuiTablePagination-input': { display: { xs: 'none', sm: 'flex' } } }} />
  );
}

// Shown where a list has nothing in it yet: an icon, what that means, and what to do next.
// `tone` is 'good' when empty is the aim (nothing waiting), otherwise neutral.
// One of the figures across the top of the orders list. It is also the way to that tab.
export function OrderTile({ to, active, icon, label, count, note, color }) {
  return (
    <Box component={RouterLink} to={to} data-order-tile={label} aria-current={active ? 'true' : undefined}
      sx={{
        ...panel, display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, alignItems: { xs: 'flex-start', sm: 'center' }, gap: { xs: 1, sm: 1.75 }, p: { xs: 1.75, sm: 2 }, textDecoration: 'none', color: 'text.primary', position: 'relative', overflow: 'hidden', minWidth: 0,
        borderColor: active ? color : 'divider', boxShadow: active ? `0 0 0 3px ${color}22` : admin.shadow,
        transition: `transform .25s ${ease}, box-shadow .25s, border-color .2s`, '&:hover': { transform: 'translateY(-3px)', borderColor: color },
      }}>
      <Box sx={{ display: 'grid', placeItems: 'center', width: { xs: 36, sm: 46 }, height: { xs: 36, sm: 46 }, borderRadius: 2.5, flexShrink: 0, color, bgcolor: `${color}1a`, '& svg': { fontSize: { xs: 20, sm: 24 } } }}>{icon}</Box>
      <Box sx={{ minWidth: 0, maxWidth: '100%' }}>
        <Typography variant="body2" color="text.secondary" noWrap sx={{ fontWeight: 500 }}>{label}</Typography>
        <Typography sx={{ ...admin.figure, fontSize: '1.5rem' }}>{count ?? '–'}</Typography>
        <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }}>{note}</Typography>
      </Box>
    </Box>
  );
}

// A tab's name with how many are under it (the orders lists' tabs)
export function TabLabel({ label, count, active }) {
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
      <span>{label}</span>
      {count !== null && count !== undefined && (
        <Box component="span" data-tab-count sx={{ minWidth: 22, height: 20, px: 0.75, borderRadius: 99, display: 'inline-grid', placeItems: 'center', fontSize: '.72rem', fontWeight: 700,
          color: active ? '#fff' : 'text.secondary', bgcolor: active ? 'primary.dark' : admin.canvas, transition: 'background-color .2s, color .2s' }}>{count}</Box>
      )}
    </Stack>
  );
}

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
