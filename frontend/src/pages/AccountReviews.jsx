// The "My reviews" section of My account: the products the customer bought in this shop and has
// not reviewed yet, each with a button to its review page (pages/Review.jsx). Once reviewed, a
// product leaves the list.
import { useEffect, useMemo, useState } from 'react';
import { useDispatch } from 'react-redux';
import { Link as RouterLink } from 'react-router';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import RateReviewOutlinedIcon from '@mui/icons-material/RateReviewOutlined';
import { getMyReviews } from '../services/accountService.js';
import { sessionExpired } from '../slices/accountSlice.js';
import { ProductImage } from '../components/ProductCard.jsx';
import { EmptyState, ErrorAlert, Loading, Panel, SectionHead } from '../components/ui.jsx';
import { Pager, useTable } from '../admin/tableTools.jsx';
import { formatDate } from '../utils/format.js';
import { reviewPath } from './Review.jsx';

export default function AccountReviews() {
  const dispatch = useDispatch();
  const [result, setResult] = useState({ data: null, error: null });
  // Only what is still waiting for a review
  const bought = result.data;
  const rows = useMemo(() => (bought ? bought.filter((row) => !row.review) : null), [bought]);
  const table = useTable(rows, { pageSize: 5 });

  useEffect(() => {
    let live = true;
    getMyReviews()
      .then((data) => { if (live) setResult({ data, error: null }); })
      .catch((error) => {
        if (!live) return;
        if (error.status === 401) dispatch(sessionExpired());
        setResult({ data: null, error });
      });
    return () => { live = false; };
  }, [dispatch]);

  const { error } = result;
  const waiting = rows ? rows.length : 0;
  return (
    <Panel sx={{ borderRadius: 4 }} data-my-reviews>
      <SectionHead icon={<RateReviewOutlinedIcon />} title="My reviews"
        text={waiting ? `${waiting} ${waiting === 1 ? 'product' : 'products'} you bought ${waiting === 1 ? 'is' : 'are'} waiting for your review. Reviews show on the website once the store has approved them.`
          : 'Review what you bought. Reviews show on the website once the store has approved them.'} />
      {error && <ErrorAlert>{error.message}</ErrorAlert>}
      {!rows && !error && <Loading />}
      {bought && bought.length === 0 && (
        <EmptyState icon={<RateReviewOutlinedIcon />} text="Once an order is paid, you can review the products in it here." to="/shop" action="Browse products" />
      )}
      {bought && bought.length > 0 && rows.length === 0 && (
        <Box data-all-reviewed>
          <EmptyState icon={<RateReviewOutlinedIcon />} title="All reviewed" text="Thank you: you have reviewed everything you bought. New purchases appear here to review." to="/shop" action="Continue shopping" />
        </Box>
      )}
      {rows && rows.length > 0 && (
        <>
          <Stack spacing={1.5}>
            {table.visible.map(({ product, bought_at: boughtAt }) => (
              <Stack key={product.id} direction={{ xs: 'column', sm: 'row' }} spacing={2} data-my-review={product.slug}
                sx={{ alignItems: { sm: 'center' }, p: { xs: 1.5, sm: 2 }, borderRadius: 3, border: 1, borderColor: 'divider' }}>
                <Stack direction="row" spacing={2} sx={{ alignItems: 'center', flex: 1, minWidth: 0 }}>
                  <Box component={RouterLink} to={`/product/${product.slug}`} aria-label={product.name}
                    sx={{ width: 64, height: 64, borderRadius: 2.5, overflow: 'hidden', flexShrink: 0, border: 1, borderColor: 'divider', display: 'block' }}>
                    <ProductImage product={product} cover sizes="thumb" />
                  </Box>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography sx={{ fontWeight: 700, overflowWrap: 'anywhere' }}>{product.name}</Typography>
                    <Typography variant="body2" color="text.secondary">Bought {formatDate(boughtAt)}{product.unit ? ` · ${product.unit}` : ''}</Typography>
                  </Box>
                </Stack>
                <Button component={RouterLink} to={reviewPath(product.slug)} variant="contained" startIcon={<RateReviewOutlinedIcon />}
                  sx={{ flexShrink: 0, alignSelf: { xs: 'flex-start', sm: 'center' } }}>
                  Write a review
                </Button>
              </Stack>
            ))}
          </Stack>
          {rows.length > 5 && <Box data-pager sx={{ mt: 2, '& .MuiTablePagination-root': { borderTop: 0 } }}><Pager {...table.pager} /></Box>}
        </>
      )}
    </Panel>
  );
}
