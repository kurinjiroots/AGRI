import { useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';
import { Link as RouterLink, useNavigate, useParams } from 'react-router';
import Alert from '@mui/material/Alert';
import AlertTitle from '@mui/material/AlertTitle';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Divider from '@mui/material/Divider';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import RateReviewOutlinedIcon from '@mui/icons-material/RateReviewOutlined';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import { useLoad } from '../hooks.js';
import { sessionExpired } from '../slices/accountSlice.js';
import { clearCart } from '../slices/cartSlice.js';
import { fetchOrder, payOrder } from '../slices/orderSlice.js';
import { formatDate, formatMoney, signInPath } from '../utils/format.js';
import { AddressLines, billingOf, deliveryOf } from '../components/Address.jsx';
import { Parcels, Tracking } from '../components/Delivery.jsx';
import { useOrdersOpen } from '../components/OrdersClosed.jsx';
import * as orderService from '../services/orderService.js';
import { EmptyState, Loading, OrderItems, OrderProgress, Panel, StatusChip } from '../components/ui.jsx';
import { PENDING_ORDER_KEY } from './Checkout.jsx';
import { MY_REVIEWS } from './Review.jsx';
import { brand } from '../brand.js';
import { purchased } from '../utils/metaPixel.js';

// Where a paid order is on its way to the customer (the same bar as the shop's panels: placed, approved
// by the shop and ready for shipment, shipped, delivered), and what happens next
const PROGRESS_NOTES = {
  processing: 'We have your order and are checking it. It will be ready for shipment soon.',
  ready: 'Your order is approved and being packed, so it can no longer be cancelled. You will get the tracking number as soon as it ships.',
  shipped: 'Your order is on its way. Its delivery details are below.',
  delivered: 'Your order has been delivered. We hope you enjoy it!',
};

export default function Order() {
  const { token } = useParams();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  // Loading the order makes the server re-check an unpaid order with the payment provider
  const { data: order, error, loading } = useLoad(fetchOrder, (state) => state.orders.current, token);
  const [payError, setPayError] = useState(null);
  const [busy, setBusy] = useState(false);
  const ordersOpen = useOrdersOpen();

  const paid = order?.payment_status === 'paid';

  useEffect(() => {
    if (!paid) return;
    try {
      if (localStorage.getItem(PENDING_ORDER_KEY) === token) {
        localStorage.removeItem(PENDING_ORDER_KEY);
        dispatch(clearCart());
        // Bought, for the shop's Meta Pixel: in the browser it was placed from, once, and never an
        // order paid with test keys (Meta would count it in its reports)
        if (order && order.token === token && !order.test) purchased(order);
      }
    } catch { /* ignore */ }
  }, [paid, token, dispatch, order]);

  async function payAgain() {
    setBusy(true);
    setPayError(null);
    try {
      const { url } = await dispatch(payOrder(token)).unwrap();
      window.location.assign(url);
    } catch (err) {
      if (err.status === 401) {
        dispatch(sessionExpired());
        return navigate(signInPath(`/order/${token}`));
      }
      setPayError(err.message);
      setBusy(false);
    }
  }

  if (loading && !order) return <Loading label="Checking your order…" />;
  if (error) {
    return <EmptyState text={error.status === 404 ? 'We could not find that order.' : error.message} to="/" action="Back to the store" />;
  }

  const cancelled = order.status === 'cancelled';

  return (
    <Stack spacing={2.5} sx={{ maxWidth: 720, mx: 'auto' }}>
      {paid && !cancelled && (
        <Alert severity="success">
          <AlertTitle>Thank you, {order.customer_name}. Your payment was received.</AlertTitle>
          You can check this order any time under <Link component={RouterLink} to="/account?tab=orders">My account</Link>.
        </Alert>
      )}
      {!paid && !cancelled && (
        <Alert severity="warning">
          <AlertTitle>Payment not completed.</AlertTitle>
          Your order is saved but has not been paid, so it will not be shipped yet.
          {order.pay_by && ordersOpen && <> Please pay by <b data-pay-by>{formatDate(order.pay_by)}</b>, or the order is cancelled.</>}
          {payError && <Typography color="error" variant="body2" sx={{ mt: 1 }}>{payError}</Typography>}
          {ordersOpen ? (
            <Box sx={{ mt: 1.5 }}>
              <Button variant="contained" disabled={busy} onClick={payAgain}>
                {busy ? 'Redirecting…' : `Pay ${formatMoney(order.total, order.currency)} now`}
              </Button>
            </Box>
          ) : <Typography variant="body2" data-orders-closed sx={{ mt: 1 }}>Online payment opens soon: you can pay for it here once it does.</Typography>}
        </Alert>
      )}
      {cancelled && (
        <Alert severity="error" data-order-cancelled={order.cancel_reason || 'cancelled'}>
          <AlertTitle>This order was cancelled.</AlertTitle>
          {order.cancel_reason === 'unpaid' && (
            <>It was not paid within {order.pay_within || 15} minutes, so nothing was charged. Your cart still has what you chose: you can <Link component={RouterLink} to="/cart">order again</Link>.</>
          )}
        </Alert>
      )}
      {/* Placed while payments were in test (a test customer trying the shop): no real money */}
      {order.test && <Alert severity="info" data-test-order>A test order: {paid ? 'it was paid' : 'it is paid'} in the payment gateway&rsquo;s test mode, so no real money {paid ? 'was' : 'is'} taken.</Alert>}

      <Panel>
        <Stack direction="row" spacing={2} sx={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', rowGap: 1 }}>
          <Typography variant="h1" sx={{ fontSize: '1.6rem' }}>Order {order.order_no}</Typography>
          <StatusChip status={order.status} />
        </Stack>
        <Typography color="text.secondary" sx={{ mb: 2 }}>Placed {formatDate(order.created_at)}</Typography>

        {paid && !cancelled && (
          <Box data-order-progress={order.status} sx={{ mt: 1, mb: 3, px: { xs: 1.5, sm: 2.5 }, pt: 2.5, pb: 2, borderRadius: 3, bgcolor: brand.bg, border: '1px solid', borderColor: 'divider' }}>
            <OrderProgress status={order.status} />
            {PROGRESS_NOTES[order.status] && (
              <Typography variant="body2" sx={{ mt: 2, textAlign: 'center', color: order.status === 'delivered' ? 'success.main' : 'text.secondary', fontWeight: order.status === 'delivered' ? 600 : 400 }}>{PROGRESS_NOTES[order.status]}</Typography>
            )}
          </Box>
        )}

        <OrderItems order={order} />
        <Parcels parcels={order.parcels} />

        {/* One tracking number per parcel: an order sent from several places travels in several */}
        {(order.shipments?.length ? order.shipments : order.awb ? [{ awb: order.awb, courier: order.courier }] : []).map((shipment, index, all) => (
          <Box key={shipment.awb || `parcel-${index}`} sx={{ mt: index ? 1.5 : 2.5 }}>
            <Tracking order={shipment} note={all.length > 1 ? `Parcel ${index + 1} of ${all.length}` : undefined} load={() => orderService.trackOrder(order.token, shipment.awb)} />
          </Box>
        ))}

        {/* The invoice is theirs once their delivery is booked (the shop has it from approval) */}
        {paid && !cancelled && (
          <Stack direction="row" spacing={1.5} data-order-invoice={order.invoice ? 'ready' : 'waiting'}
            sx={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', rowGap: 1, mt: 2.5, p: 2, borderRadius: 3, bgcolor: order.invoice ? brand.tintMid : brand.bg, border: '1px solid', borderColor: order.invoice ? '#bfe3dd' : 'divider' }}>
            <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minWidth: 0 }}>
              <ReceiptLongOutlinedIcon sx={{ color: order.invoice ? 'primary.main' : 'text.secondary' }} />
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={{ fontWeight: 600 }}>{order.invoice ? `Invoice ${order.invoice.number}` : 'Invoice'}</Typography>
                <Typography variant="body2" color="text.secondary">
                  {order.invoice ? 'Open it to print or save as a PDF.' : 'Your invoice will be ready as soon as your delivery is booked.'}
                </Typography>
              </Box>
            </Stack>
            {order.invoice && <Button component={RouterLink} to={`/order/${order.token}/invoice`} variant="contained" startIcon={<DownloadOutlinedIcon />}>Download invoice</Button>}
          </Stack>
        )}

        {/* Buyers review what they bought from their account, one page per product */}
        {paid && !cancelled && (
          <Stack direction="row" spacing={1.5} data-order-review
            sx={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', rowGap: 1, mt: 1.5, p: 2, borderRadius: 3, bgcolor: brand.bg, border: '1px solid', borderColor: 'divider' }}>
            <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minWidth: 0 }}>
              <RateReviewOutlinedIcon sx={{ color: 'primary.main' }} />
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={{ fontWeight: 600 }}>{order.status === 'delivered' ? 'How was your order?' : 'Review what you bought'}</Typography>
                <Typography variant="body2" color="text.secondary">Your review helps other shoppers. It shows on the website once the store has approved it.</Typography>
              </Box>
            </Stack>
            <Button component={RouterLink} to={MY_REVIEWS} variant="outlined">Write a review</Button>
          </Stack>
        )}

        <Divider sx={{ my: 2.5 }} />
        <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
          <Box>
            <Typography variant="h3" sx={{ mb: 1 }}>Delivery address</Typography>
            <AddressLines address={deliveryOf(order)} />
          </Box>
          <Box>
            <Typography variant="h3" sx={{ mb: 1 }}>Billing address</Typography>
            <AddressLines address={billingOf(order)} />
          </Box>
        </Box>
        <Typography color="text.secondary" sx={{ mt: 1.5, overflowWrap: 'anywhere' }}>Order updates go to {order.email}</Typography>
        {order.notes && <Typography color="text.secondary" sx={{ mt: 1 }}>Notes: {order.notes}</Typography>}
      </Panel>

      <Box><Button component={RouterLink} to="/shop">Continue shopping</Button></Box>
    </Stack>
  );
}
