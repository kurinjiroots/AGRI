import { useState } from 'react';
import { useDispatch } from 'react-redux';
import { Link as RouterLink, useNavigate, useParams } from 'react-router';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined';
import { useLoad } from '../hooks.js';
import { fetchOrder, mockPay } from '../slices/orderSlice.js';
import { formatMoney } from '../utils/format.js';
import { ErrorAlert, Loading, Panel } from '../components/ui.jsx';

// Stand-in for the real card payment page while PAYMENT_PROVIDER=mock
export default function MockPay() {
  const { token } = useParams();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { data: order, error } = useLoad(fetchOrder, (state) => state.orders.current, token);
  const [payError, setPayError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function pay() {
    setBusy(true);
    try {
      await dispatch(mockPay(token)).unwrap();
      navigate(`/order/${token}`);
    } catch (err) {
      setPayError(err.message);
      setBusy(false);
    }
  }

  if (error) return <ErrorAlert>{error.message}</ErrorAlert>;
  if (!order) return <Loading />;

  return (
    <Panel sx={{ maxWidth: 520, mx: 'auto', mt: { xs: 1, md: 4 }, p: { xs: 3, sm: 5 }, textAlign: 'center' }}>
      <Stack spacing={2} sx={{ alignItems: 'center' }}>
        <PaymentsOutlinedIcon color="primary" sx={{ fontSize: 56 }} />
        <Chip label="Test payment page" color="warning" size="small" />
        <Typography variant="h1">Pay {formatMoney(order.total, order.currency)}</Typography>
        <Typography color="text.secondary">
          Order {order.order_no}. This page replaces the real card form while the store is in test mode.
          No card is charged.
        </Typography>
        {payError && <ErrorAlert sx={{ mb: 0, width: '100%' }}>{payError}</ErrorAlert>}
        {order.payment_status === 'paid' ? (
          <Button component={RouterLink} to={`/order/${token}`} variant="contained" size="large">Already paid: view order</Button>
        ) : (
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ width: { xs: '100%', sm: 'auto' } }}>
            <Button variant="contained" size="large" disabled={busy} onClick={pay}>Simulate successful payment</Button>
            <Button component={RouterLink} to={`/order/${token}`} variant="outlined" size="large">Cancel payment</Button>
          </Stack>
        )}
      </Stack>
    </Panel>
  );
}
