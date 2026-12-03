import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link as RouterLink, useNavigate } from 'react-router';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Divider from '@mui/material/Divider';
import ListItemIcon from '@mui/material/ListItemIcon';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Typography from '@mui/material/Typography';
import FavoriteBorderIcon from '@mui/icons-material/FavoriteBorder';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import LocationOnOutlinedIcon from '@mui/icons-material/LocationOnOutlined';
import LogoutIcon from '@mui/icons-material/Logout';
import PersonOutlinedIcon from '@mui/icons-material/PersonOutlined';
import RateReviewOutlinedIcon from '@mui/icons-material/RateReviewOutlined';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import SupportAgentOutlinedIcon from '@mui/icons-material/SupportAgentOutlined';
import { logout } from '../slices/accountSlice.js';
import { brand } from '../brand.js';

// Shows only the icon on phones
const buttonSx = { minWidth: 0, '& .MuiButton-startIcon': { mr: { xs: 0, sm: 1 } }, '& .MuiButton-endIcon': { ml: 0.25, display: { xs: 'none', sm: 'inherit' } } };
const Label = ({ children }) => <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>{children}</Box>;

// Header button: "Sign in" for guests, a dropdown with the account links and Sign out for customers
export default function AccountMenu() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const customer = useSelector((state) => state.account.customer);
  const [anchor, setAnchor] = useState(null);

  if (!customer) {
    return (
      <Button component={RouterLink} to="/login" color="inherit" startIcon={<PersonOutlinedIcon />} aria-label="Sign in" sx={buttonSx}>
        <Label>Sign in</Label>
      </Button>
    );
  }

  const close = () => setAnchor(null);

  async function signOut() {
    close();
    await dispatch(logout());
    navigate('/');
  }

  const link = (to, icon, label) => (
    <MenuItem component={RouterLink} to={to} onClick={close}>
      <ListItemIcon>{icon}</ListItemIcon>
      {label}
    </MenuItem>
  );

  return (
    <>
      <Button color="inherit" startIcon={<PersonOutlinedIcon />} endIcon={<KeyboardArrowDownIcon />} sx={buttonSx}
        id="account-button" aria-label="My account" aria-haspopup="menu" aria-controls={anchor ? 'account-menu' : undefined} aria-expanded={anchor ? 'true' : undefined}
        onClick={(event) => setAnchor(event.currentTarget)}>
        <Label>My account</Label>
      </Button>
      <Menu id="account-menu" anchorEl={anchor} open={!!anchor} onClose={close}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        sx={{ '& .MuiMenu-paper': { minWidth: 230, mt: 0.5, border: 1, borderColor: 'divider', boxShadow: `0 12px 28px rgba(${brand.rgb.menuShadow},.16)` } }}>
        <Box sx={{ px: 2, py: 1, maxWidth: 280 }}>
          <Typography noWrap sx={{ fontWeight: 600 }}>{customer.name}</Typography>
          <Typography variant="body2" color="text.secondary" noWrap>{customer.email}</Typography>
        </Box>
        <Divider sx={{ my: 0.5 }} />
        {link('/account', <PersonOutlinedIcon fontSize="small" />, 'My profile')}
        {link('/account?tab=address', <LocationOnOutlinedIcon fontSize="small" />, 'My address')}
        {link('/account?tab=orders', <ReceiptLongOutlinedIcon fontSize="small" />, 'My orders')}
        {link('/account?tab=reviews', <RateReviewOutlinedIcon fontSize="small" />, 'My reviews')}
        {link('/wishlist', <FavoriteBorderIcon fontSize="small" />, 'My wishlist')}
        {link('/account?tab=support', <SupportAgentOutlinedIcon fontSize="small" />, 'Customer support')}
        <Divider sx={{ my: 0.5 }} />
        <MenuItem onClick={signOut}>
          <ListItemIcon><LogoutIcon fontSize="small" /></ListItemIcon>
          Sign out
        </MenuItem>
      </Menu>
    </>
  );
}
