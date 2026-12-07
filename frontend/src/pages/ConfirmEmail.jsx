import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useSearchParams } from 'react-router';
import MarkEmailReadOutlinedIcon from '@mui/icons-material/MarkEmailReadOutlined';
import EmailOutlinedIcon from '@mui/icons-material/EmailOutlined';
import { confirmEmail } from '../services/accountService.js';
import { fetchAccount } from '../slices/accountSlice.js';
import { EmptyState, Loading } from '../components/ui.jsx';
import { signInPath } from '../utils/format.js';

// The page the "Confirm my email" link opens (?token=…): it confirms the address straight away
export default function ConfirmEmail() {
  const [params] = useSearchParams();
  const dispatch = useDispatch();
  const { customer, checked } = useSelector((state) => state.account);
  const token = params.get('token') || '';
  const [answer, setAnswer] = useState(token ? null : { failed: 'This link is not complete.' });
  const asked = useRef(false);

  useEffect(() => {
    if (!token || asked.current) return;
    asked.current = true;
    confirmEmail(token)
      .then((done) => {
        setAnswer({ email: done.email });
        // Signed in as that customer: their account shows it confirmed
        if (done.customer) dispatch(fetchAccount());
      })
      .catch((err) => setAnswer({ failed: err.message }));
  }, [token, dispatch]);

  if (!answer || !checked) return <Loading />;
  if (answer.email) {
    return (
      <EmptyState icon={<MarkEmailReadOutlinedIcon />} title="Your email is confirmed"
        text={`Thank you. Order updates and receipts will come to ${answer.email}.`} to="/shop" action="Continue shopping" />
    );
  }
  if (customer && customer.email_confirmed) {
    return <EmptyState icon={<MarkEmailReadOutlinedIcon />} title="Your email is already confirmed" text={`${customer.email} is confirmed. There is nothing more to do.`} to="/shop" action="Continue shopping" />;
  }
  return (
    <EmptyState icon={<EmailOutlinedIcon />} title="This link did not work"
      text={`${answer.failed} ${customer ? 'You can send yourself a new link from your account.' : 'Sign in to send yourself a new link from your account.'}`}
      to={customer ? '/account?tab=profile' : signInPath('/account?tab=profile')} action={customer ? 'My account' : 'Sign in'} />
  );
}
