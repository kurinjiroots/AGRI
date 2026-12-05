import { useSelector } from 'react-redux';
import Alert from '@mui/material/Alert';
import AlertTitle from '@mui/material/AlertTitle';
import ScheduleOutlinedIcon from '@mui/icons-material/ScheduleOutlined';
import { brand } from '../brand.js';

// Can shoppers order now? The admin keeps online orders switched off (Settings › Online orders)
// until the payment gateway takes real payments. Meanwhile shoppers can browse and fill their
// carts, but there is no checkout, no "Buy now" and no paying. The server refuses orders too.
export const useOrdersOpen = () => useSelector((state) => state.store.settings.orders_open === true);

// Shown where the checkout button would be
export default function OrdersClosed({ children, sx }) {
  return (
    <Alert severity="info" icon={<ScheduleOutlinedIcon />} data-orders-closed
      sx={{ textAlign: 'left', bgcolor: brand.tintSoft, color: 'text.primary', '& .MuiAlert-icon': { color: 'primary.main' }, ...sx }}>
      <AlertTitle sx={{ fontWeight: 700 }}>Online ordering opens soon</AlertTitle>
      {children || 'We are setting up secure online payment. Your cart is saved, so you can order as soon as it opens.'}
    </Alert>
  );
}
