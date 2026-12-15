import Button from '@mui/material/Button';
import SvgIcon from '@mui/material/SvgIcon';
import { markGoogleSignIn } from '../slices/accountSlice.js';

// Google's own "G", in its colours (its sign-in buttons must show it as it is)
function GoogleG(props) {
  return (
    <SvgIcon viewBox="0 0 48 48" {...props}>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </SvgIcon>
  );
}

// Why a Google sign-in came back to the page without signing in (?google=…, accountController)
export const GOOGLE_PROBLEMS = {
  cancelled: 'Signing in with Google was cancelled. Try again, or use your email and password.',
  failed: 'We could not sign you in with Google. Please try again.',
  unverified: 'Your Google account’s email address is not verified, so it cannot be used here. Use your email and password instead.',
  'other-google': 'An account with this email is already linked to a different Google account. Use that Google account, or your email and password.',
  off: 'Signing in with Google is not available at the moment. Use your email and password.',
};

// "Continue with Google": the browser goes to Google's page and comes back signed in (to `next`, a
// page on this site), or back to this page. Drawn the way Google asks for its sign-in buttons: white,
// a grey outline, dark text, the G in colour.
export default function GoogleButton({ page = 'login', next = '' }) {
  const query = new URLSearchParams({ page, ...(next ? { next } : {}) });
  return (
    <Button component="a" href={`/api/account/google?${query}`} onClick={markGoogleSignIn} size="large" fullWidth data-google-sign-in
      startIcon={<GoogleG sx={{ fontSize: '20px !important' }} />}
      sx={{
        bgcolor: '#fff', color: '#1f1f1f', border: '1px solid #747775', boxShadow: 'none', textTransform: 'none',
        fontFamily: 'Roboto, Arial, sans-serif', fontWeight: 500, fontSize: '0.95rem', letterSpacing: '0.01em',
        '&:hover': { bgcolor: '#f8faff', borderColor: '#747775', boxShadow: '0 1px 3px rgba(60,64,67,.3)' },
      }}>
      Continue with Google
    </Button>
  );
}
