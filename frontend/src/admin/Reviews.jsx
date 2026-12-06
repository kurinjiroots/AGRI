import { useState } from 'react';
import { useDispatch } from 'react-redux';
import { useSearchParams } from 'react-router';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Link from '@mui/material/Link';
import Rating from '@mui/material/Rating';
import Stack from '@mui/material/Stack';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import CheckIcon from '@mui/icons-material/Check';
import CloseIcon from '@mui/icons-material/Close';
import RateReviewOutlinedIcon from '@mui/icons-material/RateReviewOutlined';
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined';
import { listReviews, setReviewStatus } from '../services/adminService.js';
import { fetchDashboard } from '../slices/adminDashboardSlice.js';
import { ErrorAlert, Loading, PageHeader, Panel } from '../components/ui.jsx';
import { AdminEmpty, NoMatches, Pager, TableToolbar, useServerTable } from './tableTools.jsx';
import { REVIEW_COLUMNS } from './exportColumns.js';
import { notifyError, notifySuccess } from '../utils/alerts.js';
import { formatDate } from '../utils/format.js';
import { currentStore, siteUrl, storeLabel } from '../site.js';

// The lists the admin can switch between; a review shows on the website only once it is approved
const FILTERS = [
  { value: 'pending', label: 'Waiting for approval' },
  { value: 'published', label: 'On the website' },
  { value: 'hidden', label: 'Not shown' },
  { value: '', label: 'All' },
];
const STATUS = {
  pending: { label: 'Waiting for approval', color: 'warning' },
  published: { label: 'On the website', color: 'success' },
  hidden: { label: 'Not shown', color: 'default' },
};
const EMPTY = {
  pending: { title: 'No reviews waiting', text: 'New reviews from buyers come here first. Each one shows on the website once you approve it.', tone: 'good' },
  published: { title: 'No reviews on the website yet', text: 'Reviews you approve show on the product page.' },
  hidden: { title: 'No hidden reviews', text: 'Reviews you reject or hide are kept here, and can be approved later.' },
  '': { title: 'No reviews yet', text: 'Only customers who bought a product can review it, from their account.' },
};

// Reviews from buyers. Only a customer who bought a product can review it. Every new or changed
// review waits here until the store approves it; the store can also reject or hide one.
export default function Reviews() {
  const dispatch = useDispatch();
  const [params] = useSearchParams();
  const [filter, setFilter] = useState(() => (FILTERS.some((f) => f.value === params.get('status')) ? params.get('status') : 'pending'));
  // The server searches the reviews and sends one page of them at a time
  const table = useServerTable(listReviews, { filters: { status: filter } });
  const reviews = table.rows;
  const counts = table.data?.counts;

  async function setStatus(review, status) {
    try {
      await setReviewStatus(review.id, status);
      notifySuccess(status === 'published' ? 'Review approved. It shows on the website now.' : review.status === 'pending' ? 'Review rejected' : 'Review hidden');
      table.reload();
      // The number of reviews waiting, in the side menu and on the dashboard
      dispatch(fetchDashboard());
    } catch (err) {
      notifyError(err.message);
    }
  }

  const shop = siteUrl(currentStore());
  const empty = EMPTY[filter];
  return (
    <>
      <PageHeader title="Reviews" subtitle={`What buyers say about ${storeLabel(currentStore())} products. Only customers who bought a product can review it, and a review shows on the website once you approve it.`} />
      <ToggleButtonGroup exclusive size="small" value={filter} onChange={(e, value) => value !== null && setFilter(value)}
        sx={{ mb: 2, bgcolor: 'background.paper', flexWrap: 'wrap' }} aria-label="Which reviews">
        {FILTERS.map((f) => (
          <ToggleButton key={f.value || 'all'} value={f.value} data-review-filter={f.value || 'all'}>
            {f.label}{counts && f.value ? ` (${counts[f.value]})` : ''}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
      {table.error && <ErrorAlert>{table.error.message}</ErrorAlert>}
      {!reviews ? (!table.error && <Loading />) : table.all === 0 ? (
        <AdminEmpty icon={<RateReviewOutlinedIcon />} title={empty.title} text={empty.text} tone={empty.tone} />
      ) : (
        <Stack spacing={1.5}>
          <Panel sx={{ p: 0, overflow: 'hidden', '& [data-table-toolbar]': { borderBottom: 0 } }}>
            <TableToolbar {...table.search} placeholder="Search by what it says, who wrote it, or the product…"
              download={async () => ({ title: 'Customer reviews', columns: REVIEW_COLUMNS, rows: await table.everyRow() })} />
          </Panel>
          {table.total === 0 && <Panel sx={{ p: 0 }}><NoMatches onClear={() => table.setQuery('')} /></Panel>}
          {reviews.map((r) => {
            const status = STATUS[r.status] || STATUS.hidden;
            return (
              <Panel key={r.id} data-admin-review={r.id} data-review-status={r.status} sx={{ opacity: r.status === 'hidden' ? 0.7 : 1 }}>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ justifyContent: 'space-between' }}>
                  <Box sx={{ minWidth: 0 }}>
                    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 0.5 }}>
                      <Rating value={r.rating} readOnly size="small" sx={{ color: '#e0a526' }} />
                      {r.title && <Typography sx={{ fontWeight: 700 }}>{r.title}</Typography>}
                      <Chip size="small" label={status.label} color={status.color} variant={r.status === 'published' ? 'outlined' : 'filled'} />
                    </Stack>
                    {r.body
                      ? <Typography color="text.secondary" sx={{ mt: 0.75, whiteSpace: 'pre-line' }}>{r.body}</Typography>
                      : <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75, fontStyle: 'italic' }}>Stars only, nothing written.</Typography>}
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                      {r.name} on{' '}
                      {r.product_slug ? <Link href={`${shop}/product/${r.product_slug}#reviews`} target="_blank" rel="noopener">{r.product_name}</Link> : r.product_name}
                      {' '}· {formatDate(r.updated_at || r.created_at)}
                      {r.updated_at && r.created_at && r.updated_at !== r.created_at && ' (changed)'}
                    </Typography>
                  </Box>
                  <Stack direction={{ xs: 'row', sm: 'column' }} spacing={1} sx={{ flexShrink: 0, alignItems: { sm: 'stretch' } }}>
                    {r.status !== 'published' && (
                      <Button size="small" variant="contained" disableElevation startIcon={<CheckIcon />} onClick={() => setStatus(r, 'published')}>Approve</Button>
                    )}
                    {r.status === 'pending' && (
                      <Button size="small" variant="outlined" color="inherit" startIcon={<CloseIcon />} onClick={() => setStatus(r, 'hidden')}>Reject</Button>
                    )}
                    {r.status === 'published' && (
                      <Button size="small" variant="outlined" color="inherit" startIcon={<VisibilityOffOutlinedIcon />} onClick={() => setStatus(r, 'hidden')}>Hide</Button>
                    )}
                  </Stack>
                </Stack>
              </Panel>
            );
          })}
          {table.total > 0 && <Panel sx={{ p: 0, overflow: 'hidden', '& .MuiTablePagination-root': { borderTop: 0 } }}><Pager {...table.pager} /></Panel>}
        </Stack>
      )}
    </>
  );
}
