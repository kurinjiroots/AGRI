import { useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link as RouterLink, useNavigate, useParams, useSearchParams } from 'react-router';
import Accordion from '@mui/material/Accordion';
import AccordionDetails from '@mui/material/AccordionDetails';
import AccordionSummary from '@mui/material/AccordionSummary';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Breadcrumbs from '@mui/material/Breadcrumbs';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Collapse from '@mui/material/Collapse';
import Link from '@mui/material/Link';
import Portal from '@mui/material/Portal';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import AddShoppingCartIcon from '@mui/icons-material/AddShoppingCart';
import ShoppingCartOutlinedIcon from '@mui/icons-material/ShoppingCartOutlined';
import BoltIcon from '@mui/icons-material/Bolt';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import LocalShippingOutlinedIcon from '@mui/icons-material/LocalShippingOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import ScheduleOutlinedIcon from '@mui/icons-material/ScheduleOutlined';
import SpaOutlinedIcon from '@mui/icons-material/SpaOutlined';
import VerifiedOutlinedIcon from '@mui/icons-material/VerifiedOutlined';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutlineOutlined';
import { useLoad, useMoney } from '../hooks.js';
import { fetchProduct } from '../slices/productSlice.js';
import { addItem, selectInCart, setQty as setCartQty } from '../slices/cartSlice.js';
import { ProductGrid, WishButton } from '../components/ProductCard.jsx';
import ProductGallery from '../components/ProductGallery.jsx';
import QuantityInput from '../components/QuantityInput.jsx';
import { PincodeCheck } from '../components/Delivery.jsx';
import { useOrdersOpen } from '../components/OrdersClosed.jsx';
import Reviews from '../components/Reviews.jsx';
import Description from '../components/Description.jsx';
import BulkEnquiry from '../components/BulkEnquiry.jsx';
import ShareButton from '../components/ShareButton.jsx';
import Stars from '../components/Stars.jsx';
import { chatProps, whatsappNumber } from '../components/WhatsAppButton.jsx';
import { EmptyState, Loading } from '../components/ui.jsx';
import { discountOf } from '../utils/format.js';
import { addedToCart, viewedProduct } from '../utils/metaPixel.js';
import { listProducts } from '../services/productService.js';
import { SectionHeading } from '../components/boutique/parts.jsx';
import { displayFont } from '../theme.js';
import { brand } from '../brand.js';

// Kurinji Roots (hills) and Agro say things in their own words
const hills = brand.mark === 'hills';

// The promises under the buttons, in each shop's words
const PROMISES = hills
  ? [[SpaOutlinedIcon, 'Grown & made in the hills'], [VerifiedOutlinedIcon, 'Quality checked, packed fresh'], [LocalShippingOutlinedIcon, 'Delivered across India'], [LockOutlinedIcon, 'Secure payment']]
  : [[VerifiedOutlinedIcon, 'Genuine products'], [SpaOutlinedIcon, 'Trusted by farmers'], [LocalShippingOutlinedIcon, 'Delivered to your door'], [LockOutlinedIcon, 'Secure payment']];

// The stock line: a coloured dot and a few words
function Stock({ stock }) {
  const [colour, text] = stock < 1 ? ['#d32f2f', 'Out of stock'] : stock <= 5 ? ['#d08a1f', `Only ${stock} left`] : ['#3f8a5a', 'In stock, ready to ship'];
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }} data-stock>
      <Box sx={{ width: 9, height: 9, borderRadius: '50%', bgcolor: colour, boxShadow: `0 0 0 4px ${colour}22` }} />
      <Typography variant="body2" sx={{ fontWeight: 600, color: colour }}>{text}</Typography>
    </Stack>
  );
}

// The pack sizes, each with its price; a sold-out size cannot be chosen
function SizePicker({ sizes, value, onChange, money }) {
  return (
    <Box data-sizes sx={{ my: 2.5 }}>
      <Typography variant="body2" sx={{ fontWeight: 700, mb: 1 }}>Pack size: <Box component="span" sx={{ fontWeight: 400 }}>{(sizes.find((s) => s.id === value) || {}).label}</Box></Typography>
      <Box role="radiogroup" aria-label="Pack size" sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.25 }}>
        {sizes.map((size) => {
          const selected = size.id === value;
          const soldOut = size.stock < 1;
          return (
            <ButtonBase key={size.id} role="radio" aria-checked={selected} disabled={soldOut} onClick={() => onChange(size.id)} data-size={size.label}
              sx={{
                minWidth: 96, px: 1.75, py: 1.1, borderRadius: 3, border: 2, flexDirection: 'column', alignItems: 'flex-start', textAlign: 'left',
                borderColor: selected ? 'primary.main' : 'divider', bgcolor: selected ? brand.tintSoft : 'background.paper',
                opacity: soldOut ? 0.8 : 1, borderStyle: soldOut ? 'dashed' : 'solid', transition: 'border-color .2s, background-color .2s', '&:hover': { borderColor: selected ? 'primary.main' : 'primary.light' },
              }}>
              <Typography sx={{ fontWeight: 700, fontSize: '.95rem' }}>{size.label}</Typography>
              <Typography variant="body2" data-size-out-of-stock={soldOut ? '' : undefined} sx={{ color: soldOut ? 'error.main' : 'text.primary', fontWeight: soldOut ? 700 : 400 }}>{soldOut ? 'Out of stock' : money(size.price)}</Typography>
            </ButtonBase>
          );
        })}
      </Box>
    </Box>
  );
}

// More from the same collection
function MoreFromCollection({ product }) {
  const [products, setProducts] = useState(null);
  const collection = product.top_category_slug || product.parent_category_slug || product.category_slug;
  useEffect(() => {
    let live = true;
    setProducts(null);
    (collection ? listProducts({ category: collection }) : listProducts({ sort: 'newest' }))
      .then((list) => { if (live) setProducts(list.filter((p) => p.id !== product.id).slice(0, 4)); })
      .catch(() => { if (live) setProducts([]); });
    return () => { live = false; };
  }, [collection, product.id]);
  if (!products || products.length === 0) return null;
  return (
    <Box component="section" sx={{ mt: { xs: 8, md: 12 } }}>
      <SectionHeading eyebrow={product.top_category_name || product.category_name || 'More to explore'} title="You may also like" />
      <ProductGrid products={products} />
    </Box>
  );
}

export default function Product() {
  const { slug } = useParams();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const money = useMoney();
  const settings = useSelector((state) => state.store.settings);
  const ordersOpen = useOrdersOpen();
  const { data: product, error, loading } = useLoad(fetchProduct, (state) => state.products.detail, slug);
  const [sizeId, setSizeId] = useState(null);
  // A link to one pack size (?size=, as from Google Shopping or Facebook) opens with that size chosen
  const [searchParams] = useSearchParams();
  const linkedSize = Number(searchParams.get('size')) || null;
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);

  const sizes = useMemo(() => (product && product.variants) || [], [product]);
  // The size linked to, else the first size in stock, is chosen to start with
  useEffect(() => {
    setQty(1);
    setAdded(false);
    setSizeId(sizes.length ? (sizes.find((s) => s.id === linkedSize) || sizes.find((s) => s.stock > 0) || sizes[0]).id : null);
  }, [slug, sizes, linkedSize]);

  const size = sizes.find((s) => s.id === sizeId) || null;
  const inCart = useSelector(selectInCart(product ? product.id : 0, size ? size.id : null));
  // The product's page, for the shop's Meta Pixel: once for each product, in the size it opens with
  const viewed = useRef(null);
  useEffect(() => {
    if (!product || product.slug !== slug || (sizes.length && !size) || viewed.current === product.slug) return;
    viewed.current = product.slug;
    viewedProduct(product, size);
  }, [product, slug, sizes, size]);

  if (loading && !product) return <Loading />;
  if (error) {
    return <EmptyState text={error.status === 404 ? 'This product is no longer available.' : error.message} to="/shop" action="Back to shop" />;
  }
  if (!product) return <Loading />;

  // The product as it would be bought: in the chosen size, if it has sizes
  const view = size ? { ...product, price: size.price, mrp: size.mrp, stock: size.stock, unit: size.label, variant_id: size.id } : product;
  const off = discountOf(view);
  const taxRate = settings.tax_enabled ? (product.tax_rate ?? settings.tax_rate) : 0;
  // Once this (in this size) is in the cart, the quantity here is the cart's: changing it changes
  // the cart, and the delivery check is for it. Before that, it is how many "Add to cart" adds.
  const carted = inCart > 0;
  const quantity = carted ? Math.max(1, Math.min(inCart, view.stock)) : Math.max(1, Math.min(qty, view.stock));
  const changeQuantity = (n) => (carted ? dispatch(setCartQty({ id: product.id, variant: size ? size.id : undefined, qty: n })) : setQty(n));
  // What a shared link says with it: "Nilgiris Mace, ₹300.00 at Kurinji Roots"
  const share = { title: product.name, text: `${product.name}, ${money(view.price)} at ${settings.store_name}`, url: `${window.location.origin}/product/${product.slug}` };
  const chat = chatProps(settings, `Hi ${settings.store_name}, I have a question about ${product.name}${size ? ` (${size.label})` : ''}: ${window.location.origin}/product/${product.slug}`);

  function addToCart() {
    if (!carted) {
      dispatch(addItem({ id: product.id, variant: size ? size.id : undefined, qty: quantity }));
      addedToCart(product, size, quantity);
    }
    setAdded(true);
    setQty(1);
  }
  // Straight to checkout, with this product added if it is not in the cart yet
  function buyNow() {
    if (!carted) {
      dispatch(addItem({ id: product.id, variant: size ? size.id : undefined, qty: quantity }));
      addedToCart(product, size, quantity);
    }
    navigate('/checkout');
  }

  const canBuy = view.stock > 0;
  const viewCart = <Button component={RouterLink} to="/cart" variant="outlined" size="large" startIcon={<ShoppingCartOutlinedIcon />} data-view-cart sx={{ flex: 1, py: 1.4, borderWidth: 2, '&:hover': { borderWidth: 2 } }}>View cart</Button>;
  const price = (
    <Stack direction="row" spacing={1.25} sx={{ alignItems: 'baseline', flexWrap: 'wrap' }}>
      <Typography sx={{ fontFamily: displayFont, fontSize: { xs: '1.8rem', md: '2.1rem' }, fontWeight: 700, color: 'text.primary', lineHeight: 1.1 }}>{money(view.price)}</Typography>
      {off > 0 && <Typography color="text.secondary" data-mrp sx={{ fontSize: '1.1rem', textDecoration: 'line-through' }}>MRP {money(view.mrp)}</Typography>}
      {off > 0 && <Box component="span" data-discount={off} sx={{ px: 1.25, py: 0.3, borderRadius: 99, fontSize: '.85rem', fontWeight: 800, color: '#fff', bgcolor: '#2f8f4e' }}>{off}% off</Box>}
    </Stack>
  );

  return (
    <Box sx={{ pb: { xs: 10, md: 0 } }}>
      <Breadcrumbs sx={{ mb: 2.5, '& a': { color: 'text.secondary' } }}>
        <Link component={RouterLink} to="/" underline="hover">Home</Link>
        <Link component={RouterLink} to="/shop" underline="hover">Shop</Link>
        {product.top_category_slug && <Link component={RouterLink} to={`/shop?category=${product.top_category_slug}`} underline="hover">{product.top_category_name}</Link>}
        {product.parent_category_slug && <Link component={RouterLink} to={`/shop?category=${product.parent_category_slug}`} underline="hover">{product.parent_category_name}</Link>}
        {product.category_slug && <Link component={RouterLink} to={`/shop?category=${product.category_slug}`} underline="hover">{product.category_name}</Link>}
      </Breadcrumbs>

      <Box sx={{ display: 'grid', gap: { xs: 3, md: 7 }, gridTemplateColumns: { xs: '1fr', md: '1.05fr 1fr' }, alignItems: 'start' }}>
        <Box sx={{ position: { md: 'sticky' }, top: { md: 110 } }}>
          <Box sx={{ position: 'relative' }}>
            <ProductGallery product={product} />
            {/* The size shown (or the product) is out of stock: said on the photo too, as in the lists */}
            {!canBuy && <Box data-sold-out sx={{ position: 'absolute', top: 14, left: 14, zIndex: 2, px: 1.4, py: 0.5, borderRadius: 1.5, fontSize: '.85rem', fontWeight: 800, color: '#fff', bgcolor: 'error.main', letterSpacing: '.02em', pointerEvents: 'none' }}>Out of stock</Box>}
          </Box>
        </Box>

        <Box>
          {product.brand && (
            <Link component={RouterLink} to={`/shop?brand=${encodeURIComponent(product.brand)}`} underline="hover" data-brand
              sx={{ display: 'inline-block', mb: 0.75, fontWeight: 700, fontSize: '.78rem', letterSpacing: '.14em', textTransform: 'uppercase', color: 'secondary.dark' }}>{product.brand}</Link>
          )}
          <Typography variant="h1" sx={{ mb: 1, fontSize: { xs: '1.9rem', md: '2.5rem' }, fontWeight: hills ? 600 : 800, lineHeight: 1.12 }}>{product.name}</Typography>
          {/* Its Tamil and local names (the product form's "Other names"), which search also finds it by */}
          {product.other_names && (
            <Typography color="text.secondary" sx={{ mt: -0.25, mb: 1.25, fontSize: '.98rem' }} data-other-names>Also called: {product.other_names}</Typography>
          )}
          {product.rating_count > 0 && (
            <Link href="#reviews" underline="none" sx={{ display: 'inline-block', mb: 1.5 }}><Stars rating={product.rating} count={product.rating_count} size="medium" /></Link>
          )}

          <Box sx={{ mt: 1 }}>{price}</Box>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }} data-tax-line>
            {view.unit ? `${view.unit} · ` : ''}{taxRate > 0 ? (settings.tax_inclusive ? `Inclusive of all taxes` : `+ ${taxRate}% ${settings.tax_label} at checkout`) : 'Price per pack'}
            {off > 0 && <Box component="span" data-saving sx={{ color: '#2f8f4e', fontWeight: 700 }}> · You save {money(view.mrp - view.price)}</Box>}
          </Typography>
          {product.seller_name && <Typography variant="body2" color="text.secondary" data-sold-by sx={{ mt: 0.5 }}>Sold by <b>{product.seller_name}</b></Typography>}

          {sizes.length > 0 && <SizePicker sizes={sizes} value={sizeId} onChange={(id) => { setSizeId(id); setQty(1); setAdded(false); }} money={money} />}

          <Box sx={{ my: 2 }}><Stock stock={view.stock} /></Box>

          {canBuy ? (
            <>
              <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', mb: 1.5 }}>
                <QuantityInput value={quantity} max={view.stock} onChange={changeQuantity} label={carted ? 'Quantity in your cart' : 'Quantity'} />
                <WishButton product={product} size="large" sx={{ border: 1, borderColor: 'divider', bgcolor: 'background.paper' }} />
                <ShareButton {...share} sx={{ border: 1, borderColor: 'divider', bgcolor: 'background.paper' }} />
              </Stack>
              {carted && (
                <Typography variant="body2" data-in-cart={inCart} sx={{ mt: -0.5, mb: 1.5, color: 'success.dark', fontWeight: 600 }}>
                  In your cart: {inCart} × {money(view.price)} = {money(inCart * view.price)}
                </Typography>
              )}
              {ordersOpen ? (
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                  {carted ? viewCart : <Button variant="outlined" size="large" startIcon={<AddShoppingCartIcon />} onClick={addToCart} sx={{ flex: 1, py: 1.4, borderWidth: 2, '&:hover': { borderWidth: 2 } }}>Add to cart</Button>}
                  <Button variant="contained" size="large" startIcon={<BoltIcon />} onClick={buyNow} data-buy-now sx={{ flex: 1, py: 1.4 }}>Buy now</Button>
                </Stack>
              ) : (
                // Online orders are not open yet: the cart can be filled, nothing can be bought
                <>
                  {carted ? <Stack direction="row">{viewCart}</Stack> : <Button variant="contained" size="large" fullWidth startIcon={<AddShoppingCartIcon />} onClick={addToCart} sx={{ py: 1.4 }}>Add to cart</Button>}
                  <Stack direction="row" spacing={1} data-orders-closed sx={{ mt: 1.25, alignItems: 'center', color: 'text.secondary' }}>
                    <ScheduleOutlinedIcon sx={{ fontSize: 18 }} />
                    <Typography variant="body2">Online ordering opens soon. Add it to your cart now and order once it opens.</Typography>
                  </Stack>
                </>
              )}
            </>
          ) : (
            <Stack spacing={1.5}>
              <Typography color="text.secondary">{sizes.length > 1 && sizes.some((s) => s.stock > 0) ? 'This size is out of stock for now. Choose another size, or save it to your wishlist and check back soon.' : 'This is out of stock for now. Save it to your wishlist and check back soon.'}</Typography>
              <Stack direction="row" spacing={1.5}>
                <WishButton product={product} size="large" sx={{ border: 1, borderColor: 'divider', bgcolor: 'background.paper' }} />
                <ShareButton {...share} sx={{ border: 1, borderColor: 'divider', bgcolor: 'background.paper' }} />
              </Stack>
            </Stack>
          )}

          <Collapse in={added} unmountOnExit>
            <Alert severity="success" sx={{ mt: 2 }} action={<Button component={RouterLink} to="/cart" color="inherit" size="small">View cart</Button>}>Added to your cart.</Alert>
          </Collapse>

          <PincodeCheck product={view} qty={quantity} />

          <BulkEnquiry product={product} sizes={sizes} sizeId={sizeId} />

          <Box data-promises sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 1.5, p: 2, borderRadius: 4, bgcolor: brand.canvas }}>
            {PROMISES.map(([Icon, text]) => (
              <Stack key={text} direction="row" spacing={1.25} sx={{ alignItems: 'center' }}>
                <Icon sx={{ color: 'primary.main', fontSize: 22 }} /><Typography variant="body2" sx={{ fontWeight: 500 }}>{text}</Typography>
              </Stack>
            ))}
          </Box>

          <Button {...chat} startIcon={whatsappNumber(settings) ? <WhatsAppIcon /> : <ChatBubbleOutlineIcon />} data-ask-chat
            sx={{ mt: 1.5, color: whatsappNumber(settings) ? '#128c4a' : 'primary.main', fontWeight: 600 }}>
            Have a question? Chat with us{whatsappNumber(settings) ? ' on WhatsApp' : ''}
          </Button>

          <Box sx={{ mt: 3, '& .MuiAccordion-root': { bgcolor: 'transparent', boxShadow: 'none', borderTop: 1, borderColor: 'divider', '&:before': { display: 'none' } }, '& .MuiAccordion-root:last-of-type': { borderBottom: 1, borderColor: 'divider' } }}>
            {product.description && (
              <Accordion defaultExpanded disableGutters>
                <AccordionSummary expandIcon={<ExpandMoreIcon />}><Typography sx={{ fontWeight: 700 }}>About this product</Typography></AccordionSummary>
                <AccordionDetails sx={{ pt: 0 }}><Description text={product.description} /></AccordionDetails>
              </Accordion>
            )}
            <Accordion disableGutters>
              <AccordionSummary expandIcon={<ExpandMoreIcon />}><Typography sx={{ fontWeight: 700 }}>Delivery</Typography></AccordionSummary>
              <AccordionDetails sx={{ pt: 0 }}>
                <Typography color="text.secondary" sx={{ lineHeight: 1.8 }}>
                  {/* Taken out of free delivery by the store: its delivery is always charged */}
                  {product.no_free_delivery ? <span data-no-free-delivery>Free delivery does not apply to this product: its delivery is always charged. </span> : <>
                    {settings.free_delivery_all ? 'Free delivery on every order. ' : <>
                      {settings.free_shipping_over > 0 ? `Free delivery on orders over ${money(settings.free_shipping_over)}. ` : ''}
                      {settings.shipping_fee > 0 ? `Otherwise delivery is ${money(settings.shipping_fee)}. ` : 'Delivery is free. '}
                    </>}
                  </>}
                  Orders are packed and sent once paid, and you can follow yours from your account.
                </Typography>
              </AccordionDetails>
            </Accordion>
            <Accordion disableGutters>
              <AccordionSummary expandIcon={<ExpandMoreIcon />}><Typography sx={{ fontWeight: 700 }}>Returns & help</Typography></AccordionSummary>
              <AccordionDetails sx={{ pt: 0 }}>
                <Typography color="text.secondary" sx={{ lineHeight: 1.8 }}>
                  Something not right with your order? Contact us from your account and we will help. Read our <Link component={RouterLink} to="/terms">terms and policies</Link>.
                </Typography>
              </AccordionDetails>
            </Accordion>
          </Box>
        </Box>
      </Box>

      <Reviews product={product} />
      <MoreFromCollection product={product} />

      {/* On phones the price and the buttons stay at the bottom of the screen. In a portal: the
          page's entrance animation would otherwise pin it to the page instead of the screen. */}
      {canBuy && (
        <Portal>
        <Box data-buy-bar sx={{
          display: { xs: 'flex', md: 'none' }, position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 1100, gap: 1, alignItems: 'center',
          px: 1.5, py: 1.25, bgcolor: 'background.paper', borderTop: 1, borderColor: 'divider', boxShadow: '0 -8px 24px rgba(0,0,0,.08)',
        }}>
          <Box sx={{ minWidth: 0, mr: 'auto' }}>
            <Typography sx={{ fontWeight: 800, lineHeight: 1.1 }}>{money(view.price)}</Typography>
            <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }}>{carted ? `${inCart} in your cart` : view.unit}</Typography>
          </Box>
          {ordersOpen ? (
            <>
              {carted
                ? <Button component={RouterLink} to="/cart" variant="outlined" sx={{ px: 1.5, borderWidth: 2, '&:hover': { borderWidth: 2 } }} aria-label="View cart"><ShoppingCartOutlinedIcon /></Button>
                : <Button variant="outlined" onClick={addToCart} sx={{ px: 1.5, borderWidth: 2, '&:hover': { borderWidth: 2 } }} aria-label="Add to cart"><AddShoppingCartIcon /></Button>}
              <Button variant="contained" onClick={buyNow} sx={{ px: 2.5 }}>Buy now</Button>
            </>
          ) : carted
            ? <Button component={RouterLink} to="/cart" variant="contained" startIcon={<ShoppingCartOutlinedIcon />} sx={{ px: 2.5 }}>View cart</Button>
            : <Button variant="contained" onClick={addToCart} startIcon={<AddShoppingCartIcon />} sx={{ px: 2.5 }}>Add to cart</Button>}
        </Box>
        </Portal>
      )}
    </Box>
  );
}
