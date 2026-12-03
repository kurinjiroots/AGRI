import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Link from '@mui/material/Link';
import Rating from '@mui/material/Rating';
import Stack from '@mui/material/Stack';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import { listReviews, setReviewStatus } from '../services/adminService.js';
import { ErrorAlert, Loading, PageHeader, Panel } from '../components/ui.jsx';
import { NoMatches, Pager, TableToolbar, useServerTable } from './tableTools.jsx';
import { notifyError, notifySuccess } from '../utils/alerts.js';
import { formatDate } from '../utils/format.js';
import { currentStore, siteUrl, storeLabel } from '../site.js';

// Reviews from buyers. Every review is published straight away (only buyers can write one); the
// store hides any that break its rules, and can show them again.
export default function Reviews() {
  const [filter, setFilter] = useState('');
  // The server searches the reviews and sends one page of them at a time
  const table = useServerTable(listReviews, { filters: { status: filter } });
  const reviews = table.rows;

  async function flip(review) {
    const status = review.status === 'published' ? 'hidden' : 'published';
    try {
      await setReviewStatus(review.id, status);
      notifySuccess(status === 'hidden' ? 'Review hidden' : 'Review shown again');
      table.reload();
    } catch (err) {
      notifyError(err.message);
    }
  }

  const shop = siteUrl(currentStore());
  return (
    <>
      <PageHeader title="Reviews" subtitle={`What buyers say about ${storeLabel(currentStore())} products. Only customers who bought a product can review it.`} />
      <ToggleButtonGroup exclusive size="small" value={filter} onChange={(e, value) => value !== null && setFilter(value)} sx={{ mb: 2, bgcolor: 'background.paper' }}>
        <ToggleButton value="">All</ToggleButton>
        <ToggleButton value="published">Shown</ToggleButton>
        <ToggleButton value="hidden">Hidden</ToggleButton>
      </ToggleButtonGroup>
      {table.error && <ErrorAlert>{table.error.message}</ErrorAlert>}
      {!reviews ? (!table.error && <Loading />) : table.all === 0 ? (
        <Typography color="text.secondary">No reviews {filter === 'hidden' ? 'hidden' : 'yet'}.</Typography>
      ) : (
        <Stack spacing={1.5}>
          <Panel sx={{ p: 0, overflow: 'hidden', '& [data-table-toolbar]': { borderBottom: 0 } }}>
            <TableToolbar {...table.search} placeholder="Search by what it says, who wrote it, or the product…" />
          </Panel>
          {table.total === 0 && <Panel sx={{ p: 0 }}><NoMatches onClear={() => table.setQuery('')} /></Panel>}
          {reviews.map((r) => (
            <Panel key={r.id} data-admin-review={r.id} sx={{ opacity: r.status === 'hidden' ? 0.65 : 1 }}>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ justifyContent: 'space-between' }}>
                <Box sx={{ minWidth: 0 }}>
                  <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 0.5 }}>
                    <Rating value={r.rating} readOnly size="small" sx={{ color: '#e0a526' }} />
                    {r.title && <Typography sx={{ fontWeight: 700 }}>{r.title}</Typography>}
                    {r.status === 'hidden' && <Chip size="small" label="Hidden" />}
                  </Stack>
                  {r.body && <Typography color="text.secondary" sx={{ mt: 0.75, whiteSpace: 'pre-line' }}>{r.body}</Typography>}
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                    {r.name} on{' '}
                    {r.product_slug ? <Link href={`${shop}/product/${r.product_slug}#reviews`} target="_blank" rel="noopener">{r.product_name}</Link> : r.product_name}
                    {' '}· {formatDate(r.updated_at || r.created_at)}
                  </Typography>
                </Box>
                <Box sx={{ flexShrink: 0 }}>
                  <Button size="small" variant="outlined" color={r.status === 'published' ? 'inherit' : 'primary'}
                    startIcon={r.status === 'published' ? <VisibilityOffOutlinedIcon /> : <VisibilityOutlinedIcon />} onClick={() => flip(r)}>
                    {r.status === 'published' ? 'Hide' : 'Show again'}
                  </Button>
                </Box>
              </Stack>
            </Panel>
          ))}
          {table.total > 0 && <Panel sx={{ p: 0, overflow: 'hidden', '& .MuiTablePagination-root': { borderTop: 0 } }}><Pager {...table.pager} /></Panel>}
        </Stack>
      )}
    </>
  );
}
