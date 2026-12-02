import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link as RouterLink } from 'react-router';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardActionArea from '@mui/material/CardActionArea';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import Skeleton from '@mui/material/Skeleton';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import AddShoppingCartIcon from '@mui/icons-material/AddShoppingCart';
import CheckIcon from '@mui/icons-material/Check';
import FavoriteIcon from '@mui/icons-material/Favorite';
import FavoriteBorderIcon from '@mui/icons-material/FavoriteBorder';
import TuneIcon from '@mui/icons-material/Tune';
import BrandIcon from './BrandIcon.jsx';
import { useMoney } from '../hooks.js';
import { addItem, selectInCart } from '../slices/cartSlice.js';
import Stars from './Stars.jsx';
import { removeWish, selectIsWished, toggleWish } from '../slices/wishlistSlice.js';
import { displayFont, ease, shadows } from '../theme.js';
import { discountOf } from '../utils/format.js';
import { Reveal } from './motion.jsx';
import { brand } from '../brand.js';

// A product without a photo shows on one of the shop's soft colours
const TONES = brand.photoTones;

// Product photo, or a coloured leaf tile when the product has no photo yet. Fills its parent.
export function ProductImage({ product }) {
  if (product.image) {
    const src = `/uploads/${product.image}`;
    // The whole photo is always shown, whatever its shape. The space it leaves at the sides or
    // top is filled with a soft blurred copy of the same photo instead of empty bars.
    return (
      <Box data-product-photo sx={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden', bgcolor: brand.photoBg }}>
        <Box component="img" src={src} alt="" aria-hidden loading="lazy"
          sx={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', filter: 'blur(18px) saturate(1.1)', transform: 'scale(1.25)', opacity: 0.55 }} />
        <Box component="img" src={src} alt={product.name} loading="lazy"
          sx={{ position: 'relative', width: '100%', height: '100%', objectFit: 'contain', display: 'block' }} />
      </Box>
    );
  }
  return (
    <Box sx={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center', ...TONES[product.id % TONES.length] }}>
      <BrandIcon sx={{ fontSize: '38%', width: '38%', height: 'auto' }} />
    </Box>
  );
}

// Heart that saves a product to the wishlist or takes it out again
export function WishButton({ product, sx, size = 'small' }) {
  const dispatch = useDispatch();
  const wished = useSelector(selectIsWished(product.id));
  const label = wished ? `Remove ${product.name} from wishlist` : `Add ${product.name} to wishlist`;
  return (
    <Tooltip title={wished ? 'Remove from wishlist' : 'Add to wishlist'}>
      <IconButton size={size} aria-label={label} aria-pressed={wished} onClick={() => dispatch(toggleWish(product.id))}
        sx={{ color: wished ? 'error.main' : 'text.secondary', '&:hover': { color: 'error.main' }, ...sx }}>
        {/* The key replays the little bounce each time it is switched on */}
        {wished ? <FavoriteIcon key="on" fontSize="inherit" sx={{ animation: `heart .45s ${ease}` }} /> : <FavoriteBorderIcon fontSize="inherit" />}
      </IconButton>
    </Tooltip>
  );
}

// Adds one of the product to the cart, for as long as there is stock that is not already in it.
// With `move`, it is the wishlist's "Move to cart": the product also leaves the wishlist.
export function AddToCartButton({ product, move = false, ...props }) {
  const dispatch = useDispatch();
  const inCart = useSelector(selectInCart(product.id));
  const hasSizes = (product.variants || []).length > 0;
  const [added, setAdded] = useState(false);

  // "Added" shows for a moment, then the button is ready again
  useEffect(() => {
    if (!added) return undefined;
    const timer = setTimeout(() => setAdded(false), 1600);
    return () => clearTimeout(timer);
  }, [added]);

  const soldOut = product.stock < 1;
  const allInCart = !soldOut && inCart >= product.stock;

  function add() {
    dispatch(addItem({ id: product.id, qty: 1 }));
    if (move) dispatch(removeWish(product.id));
    else setAdded(true);
  }

  // A product in pack sizes: the size is chosen on its page
  if (hasSizes) {
    return (
      <Button component={RouterLink} to={`/product/${product.slug}`} variant="contained" size="small" fullWidth disabled={soldOut}
        startIcon={<TuneIcon />} aria-label={`Choose a size: ${product.name}`} {...props}>
        {soldOut ? 'Out of stock' : 'Choose size'}
      </Button>
    );
  }

  let label = move ? 'Move to cart' : 'Add to cart';
  if (soldOut) label = 'Out of stock';
  else if (added) label = 'Added';
  else if (allInCart) label = 'All in cart';

  return (
    <Button variant={added ? 'outlined' : 'contained'} size="small" fullWidth disabled={soldOut || allInCart} onClick={add}
      startIcon={added ? <CheckIcon /> : <AddShoppingCartIcon />} aria-label={`${label}: ${product.name}`} {...props}>
      {label}
    </Button>
  );
}

// "From ₹60" for a product in several sizes at different prices
const fromPrice = (product) => {
  const sizes = product.variants || [];
  return sizes.length > 1 && new Set(sizes.map((s) => s.price)).size > 1;
};

// Kurinji Roots' boutique look (brand.js) has its own card; Agro has the card further down
const boutique = brand.style === 'boutique';

// `columns` is how many cards go in a row on a computer
const gridSx = (columns = 4) => ({
  display: 'grid', gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', sm: 'repeat(3, minmax(0, 1fr))', md: `repeat(${columns}, minmax(0, 1fr))` },
  ...(boutique ? { columnGap: { xs: 2, sm: 3 }, rowGap: { xs: 3.5, sm: 5 } } : { gap: { xs: 1.5, sm: 2.5 } }),
});

// `reveal` fades each card in as it scrolls into view, cards in a row one after another.
// Turn it off where the whole grid is animated instead (the shop's category switch).
// `moveToCart` is for the wishlist page.
export function ProductGrid({ products, reveal = true, moveToCart = false, columns = 4 }) {
  const Item = boutique ? BoutiqueCard : ProductCard;
  return (
    <Box sx={gridSx(columns)}>
      {products.map((p, i) => (reveal
        ? <Reveal key={p.id} delay={(i % 4) * 70}><Item product={p} moveToCart={moveToCart} /></Reveal>
        : <Item key={p.id} product={p} moveToCart={moveToCart} />))}
    </Box>
  );
}

// Kurinji Roots' card: no box, a tall photo with rounded corners, the name in the display face.
// "Add to cart" rises over the photo on hover (and stays there on touch screens).
export function BoutiqueCard({ product, moveToCart = false }) {
  const money = useMoney();
  const off = discountOf(product);
  const pill = { position: 'absolute', top: 12, left: 12, px: 1.25, height: 26, display: 'inline-flex', alignItems: 'center', borderRadius: 99, fontSize: '.74rem', fontWeight: 700, letterSpacing: '.04em' };
  return (
    <Box data-product-card={product.id} sx={{
      position: 'relative', height: '100%',
      '&:hover .product-photo': { transform: 'scale(1.06)' },
      '&:hover .quick-add, &:focus-within .quick-add': { opacity: 1, transform: 'none' },
      '@media (hover: none)': { '& .quick-add': { opacity: 1, transform: 'none' } },
    }}>
      <Box sx={{ position: 'relative', aspectRatio: '4 / 5', borderRadius: 4, overflow: 'hidden', bgcolor: brand.photoBg }}>
        <Box component={RouterLink} to={`/product/${product.slug}`} aria-label={product.name} sx={{ display: 'block', width: '100%', height: '100%' }}>
          <Box className="product-photo" sx={{ width: '100%', height: '100%', transition: `transform .8s ${ease}` }}><ProductImage product={product} /></Box>
        </Box>
        {product.stock < 1 && <Box sx={{ ...pill, bgcolor: 'rgba(255,255,255,.92)', color: 'text.secondary' }}>Sold out</Box>}
        {product.stock > 0 && off > 0 && <Box data-discount={off} sx={{ ...pill, bgcolor: brand.secondary.main, color: brand.secondary.contrastText }}>−{off}%</Box>}
        {product.stock > 0 && !off && product.featured === 1 && <Box sx={{ ...pill, bgcolor: 'rgba(255,255,255,.92)', color: 'primary.main' }}>Hand-picked</Box>}
        <WishButton product={product} sx={{ position: 'absolute', top: 8, right: 8, fontSize: 20, bgcolor: 'rgba(255,255,255,.9)', backdropFilter: 'blur(4px)', '&:hover': { bgcolor: '#fff' } }} />
        <Box className="quick-add" sx={{ position: 'absolute', left: 12, right: 12, bottom: 12, opacity: 0, transform: 'translateY(10px)', transition: `opacity .3s, transform .35s ${ease}` }}>
          <AddToCartButton product={product} move={moveToCart} sx={{ py: 1, boxShadow: `0 10px 24px rgba(${brand.rgb.shadow},.25)`, '&.Mui-disabled': { bgcolor: 'rgba(255,255,255,.92)', color: 'text.secondary' } }} />
        </Box>
      </Box>
      <Box component={RouterLink} to={`/product/${product.slug}`} sx={{ display: 'block', pt: 1.75, color: 'inherit', textDecoration: 'none', '&:hover .product-name': { color: 'primary.main' } }}>
        {product.category_name && (
          <Typography sx={{ color: 'text.secondary', fontSize: '.7rem', fontWeight: 600, letterSpacing: '.16em', textTransform: 'uppercase', mb: 0.5 }} noWrap>{product.category_name}</Typography>
        )}
        <Typography className="product-name" sx={{ fontFamily: displayFont, fontWeight: 600, fontSize: { xs: '1rem', sm: '1.12rem' }, lineHeight: 1.3, mb: 0.75, transition: 'color .2s',
          display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{product.name}</Typography>
        <Stars rating={product.rating} count={product.rating_count} sx={{ mb: 0.5 }} />
        <Box sx={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 0.75 }}>
          <Typography component="span" sx={{ fontWeight: 700, fontSize: '1.05rem', color: 'text.primary' }}>{fromPrice(product) ? 'From ' : ''}{money(product.price)}</Typography>
          {off > 0 && <Typography component="span" variant="body2" color="text.secondary" data-mrp sx={{ textDecoration: 'line-through' }}>{money(product.mrp)}</Typography>}
          {product.unit && <Typography component="span" variant="body2" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>· {(product.variants || []).length > 1 ? `${product.variants.length} sizes` : product.unit}</Typography>}
        </Box>
      </Box>
    </Box>
  );
}

// Grey placeholders in the shape of the grid while products load
export function ProductGridSkeleton({ count = 4, columns = 4 }) {
  if (boutique) {
    return (
      <Box sx={gridSx(columns)} role="status" aria-label="Loading products">
        {Array.from({ length: count }, (_, i) => (
          <Box key={i}>
            <Skeleton variant="rounded" animation="wave" sx={{ aspectRatio: '4 / 5', height: 'auto', borderRadius: 4 }} />
            <Skeleton width="35%" sx={{ mt: 1.5 }} />
            <Skeleton width="80%" height={28} />
            <Skeleton width="45%" />
          </Box>
        ))}
      </Box>
    );
  }
  return (
    <Box sx={gridSx(columns)} role="status" aria-label="Loading products">
      {Array.from({ length: count }, (_, i) => (
        <Card key={i} sx={{ borderRadius: 4 }}>
          <Skeleton variant="rectangular" animation="wave" sx={{ aspectRatio: '4 / 3', height: 'auto' }} />
          <CardContent>
            <Skeleton width="40%" />
            <Skeleton width="85%" height={28} />
            <Skeleton width="55%" />
            <Skeleton variant="rounded" height={32} sx={{ mt: 1 }} />
          </CardContent>
        </Card>
      ))}
    </Box>
  );
}

export default function ProductCard({ product, moveToCart = false }) {
  const money = useMoney();
  const off = discountOf(product);
  return (
    <Card sx={{
      borderRadius: 4, height: '100%', display: 'flex', flexDirection: 'column', position: 'relative', boxShadow: shadows.soft, borderColor: `rgba(${brand.rgb.shadow},.08)`,
      transition: `box-shadow .3s, transform .3s ${ease}, border-color .3s`,
      '&:hover': { boxShadow: shadows.lifted, transform: 'translateY(-6px)', borderColor: 'primary.light' },
      '&:hover .product-photo': { transform: 'scale(1.07)' },
    }}>
      {/* The photo and text open the product; the heart and the cart button sit outside this link */}
      <CardActionArea component={RouterLink} to={`/product/${product.slug}`} sx={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'stretch' }}>
        <Box sx={{ aspectRatio: '4 / 3', position: 'relative', overflow: 'hidden' }}>
          <Box className="product-photo" sx={{ width: '100%', height: '100%', transition: `transform .6s ${ease}` }}>
            <ProductImage product={product} />
          </Box>
          {product.stock < 1 && <Chip label="Out of stock" size="small" sx={{ position: 'absolute', top: 8, left: 8, bgcolor: 'rgba(255,255,255,.92)' }} />}
          {/* An offer says more to a shopper than "Featured", so it takes the corner when there is one */}
          {product.stock > 0 && off > 0 && (
            <Box data-discount={off} sx={{ position: 'absolute', top: 8, left: 8, px: 1.1, height: 24, display: 'inline-flex', alignItems: 'center', borderRadius: 99, color: '#fff', bgcolor: '#e4572e', fontFamily: displayFont, fontWeight: 800, fontSize: '.74rem', lineHeight: 1, letterSpacing: '.03em', whiteSpace: 'nowrap', boxShadow: '0 4px 10px rgba(228,87,46,.35)' }}>
              {off}% OFF
            </Box>
          )}
          {product.stock > 0 && !off && product.featured === 1 && (
            <Chip label="Featured" size="small" color="secondary" sx={{ position: 'absolute', top: 8, left: 8, fontWeight: 600 }} />
          )}
        </Box>
        <CardContent sx={{ flex: 1, p: { xs: 1.5, sm: 2 }, pb: { xs: 1, sm: 1.25 } }}>
          {product.category_name && (
            <Typography sx={{ display: 'inline-block', mb: 0.75, px: 1, py: 0.25, borderRadius: 99, bgcolor: brand.tint, color: 'primary.dark', fontSize: '.7rem', fontWeight: 700, letterSpacing: '.04em', textTransform: 'uppercase' }}>{product.category_name}</Typography>
          )}
          {/* Two lines at most, so every card in a row lines up */}
          <Typography variant="h3" sx={{ mb: 0.75, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{product.name}</Typography>
          {product.brand && <Typography variant="body2" color="text.secondary" data-brand sx={{ mt: -0.25, mb: 0.5 }}>{product.brand}</Typography>}
          <Stars rating={product.rating} count={product.rating_count} sx={{ display: 'flex', mb: 0.5 }} />
          <Typography component="span" color="primary.dark" sx={{ fontFamily: displayFont, fontWeight: 800, fontSize: '1.2rem' }}>{fromPrice(product) ? 'From ' : ''}{money(product.price)}</Typography>
          {off > 0 && <Typography component="span" variant="body2" color="text.secondary" data-mrp sx={{ ml: 0.75, textDecoration: 'line-through' }}>{money(product.mrp)}</Typography>}
          {/* The unit never breaks in the middle: if it does not fit beside the price it moves down whole */}
          {product.unit && <Typography component="span" variant="body2" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}> / {(product.variants || []).length > 1 ? `${product.variants.length} sizes` : product.unit}</Typography>}
        </CardContent>
      </CardActionArea>

      <WishButton product={product}
        sx={{ position: 'absolute', top: 8, right: 8, fontSize: 20, bgcolor: 'rgba(255,255,255,.92)', boxShadow: '0 2px 6px rgba(0,0,0,.12)', '&:hover': { bgcolor: '#fff', color: 'error.main' } }} />

      <Box sx={{ px: { xs: 1.5, sm: 2 }, pb: { xs: 1.5, sm: 2 } }}>
        <AddToCartButton product={product} move={moveToCart} />
      </Box>
    </Card>
  );
}
