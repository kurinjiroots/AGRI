import { useEffect } from 'react';
import { useSelector } from 'react-redux';
import { startPixel } from '../utils/metaPixel.js';

// Starts the shop's Meta Pixel (utils/metaPixel.js) once the shop's settings are in and the server
// has said who is signed in, so a signed-in customer is matched to their Meta account. Nothing in
// a shop without a pixel.
export default function MetaPixel() {
  const id = useSelector((state) => state.store.settings?.meta_pixel_id || '');
  const currency = useSelector((state) => state.store.settings?.currency || 'INR');
  const { customer, checked } = useSelector((state) => state.account);
  useEffect(() => {
    if (id && checked) startPixel(id, customer, currency);
  }, [id, checked, customer, currency]);
  return null;
}
