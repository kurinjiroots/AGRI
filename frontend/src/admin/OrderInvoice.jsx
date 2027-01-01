// A website order's invoice in the admin panel (asked for on 1 Jan 2027: the admin needs it as soon
// as the order is approved, before delivery is booked; the customer has it once delivery is booked).
// It opens on its own, from the order, so only the invoice is printed.
import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { EmptyState, Loading } from '../components/ui.jsx';
import { InvoiceSheets } from '../pages/Invoice.jsx';
import { getOrder } from '../services/adminService.js';
import { siteUrl } from '../site.js';

export default function OrderInvoice() {
  const { id } = useParams();
  const [order, setOrder] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => { getOrder(id).then(setOrder).catch(setError); }, [id]);

  if (error) return <EmptyState text={error.status === 404 ? 'We could not find that order.' : error.message} to="/orders" action="Back to the orders" />;
  if (!order) return <Loading fullPage label="Preparing the invoice…" />;
  if (!order.invoice) return <EmptyState title="No invoice yet" text="An order's invoice is issued when you approve it." to={`/orders/${id}`} action="Back to the order" />;
  // Its QR code opens the customer's copy on the shop's website (theirs once delivery is booked)
  return <InvoiceSheets order={order} link={siteUrl(order.store || 'agro', `/order/${order.token}/invoice`)} />;
}
