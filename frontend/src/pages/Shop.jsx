import { useEffect, useMemo, useState } from 'react';
import { searched } from '../utils/metaPixel.js';
import { Link as RouterLink, useSearchParams } from 'react-router';
import Badge from '@mui/material/Badge';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import Collapse from '@mui/material/Collapse';
import Drawer from '@mui/material/Drawer';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Slider from '@mui/material/Slider';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import AddIcon from '@mui/icons-material/Add';
import CloseIcon from '@mui/icons-material/Close';
import RemoveIcon from '@mui/icons-material/Remove';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import SearchOffIcon from '@mui/icons-material/SearchOff';
import TuneIcon from '@mui/icons-material/Tune';
import { useCategoryTree, useLoad, useMoney } from '../hooks.js';
import { fetchProducts } from '../slices/productSlice.js';
import { listBrands } from '../services/productService.js';
import { ProductGrid, ProductGridSkeleton } from '../components/ProductCard.jsx';
import { EmptyState, ErrorAlert } from '../components/ui.jsx';
import { displayFont, ease, panel } from '../theme.js';
import { categoryPath, discountOf } from '../utils/format.js';
import { tinyPhoto } from '../utils/photos.js';
import { shopCopy } from '../site.js';
import { brand } from '../brand.js';

// Kurinji Roots' boutique look (brand.js): the filters sit beside the products with a hairline
// between them, and the heading is large and open, with no boxes round either
const flat = brand.style === 'boutique';
const FLAT_ASIDE = { borderRight: 1, borderColor: 'divider', pr: 1, '& [data-filter]:first-of-type': { borderTop: 0 } };
const FLAT_HEAD = { pb: 2.5, mb: 3.5, borderBottom: 1, borderColor: 'divider' };

const SORTS = [['newest', 'Newest'], ['price_asc', 'Price: low to high'], ['price_desc', 'Price: high to low'], ['name', 'Name']];

// One block of the filter panel, with a heading that folds it away
function FilterSection({ title, children, startOpen = true }) {
  const [open, setOpen] = useState(startOpen);
  return (
    <Box data-filter={title} sx={{ borderTop: 1, borderColor: 'divider' }}>
      <Stack component="button" type="button" direction="row" aria-expanded={open} onClick={() => setOpen(!open)}
        sx={{ width: '100%', alignItems: 'center', justifyContent: 'space-between', px: 2, py: 1.5, border: 0, bgcolor: 'transparent', cursor: 'pointer', color: 'text.primary', fontFamily: displayFont, fontWeight: 700, fontSize: '.8rem', letterSpacing: '.08em', textTransform: 'uppercase' }}>
        {title}
        <ExpandMoreIcon sx={{ color: 'text.secondary', transform: open ? 'rotate(180deg)' : 'none', transition: `transform .25s ${ease}` }} />
      </Stack>
      <Collapse in={open}><Box sx={{ px: 2, pb: 2 }}>{children}</Box></Collapse>
    </Box>
  );
}

// A line in the category list. The open one is marked; `level` 1 is a subcategory.
// Its tick box (`checked`, `onCheck`) adds it to the categories shown together, or takes it away;
// its name opens it alone.
// `level` is how deep the category is: 0 for a main category, then 1 and 2.
// A category with something inside it gets a + at the end of its line (− while it is open):
// `open` says which, and `onToggle` flips it without leaving the page.
function CategoryLine({ to, label, active, level = 0, onPick, open, onToggle, checked, onCheck }) {
  return (
    <Stack direction="row" data-filter-category={label} data-open={onToggle ? String(!!open) : undefined}
      sx={{
        alignItems: 'center', borderRadius: 1.5, bgcolor: active ? brand.tint : 'transparent', transition: 'background-color .2s',
        '&:hover': { bgcolor: active ? brand.tint : `rgba(${brand.rgb.primary},.07)` },
      }}>
      <Checkbox size="small" checked={!!checked} onChange={onCheck} data-category-tick={label}
        slotProps={{ input: { 'aria-label': checked ? `Stop showing ${label}` : `Show ${label} too` } }}
        sx={{ p: 0.5, ml: 0.25 + level * 1.5, flex: 'none' }} />
      <Box component={RouterLink} to={to} onClick={onPick} aria-current={active ? 'true' : undefined}
        sx={{
          flex: 1, minWidth: 0, display: 'block', py: 0.6, pl: 0.25, pr: 1, textDecoration: 'none', fontSize: level ? '.9rem' : '.95rem',
          color: active ? 'primary.dark' : level ? 'text.secondary' : 'text.primary', fontWeight: active ? 700 : level ? 400 : 500,
          transition: 'color .2s, padding-left .2s', '&:hover': { color: 'primary.dark', pl: 0.75 },
        }}>
        {label}
      </Box>
      {onToggle && (
        <IconButton size="small" onClick={onToggle} aria-expanded={!!open} aria-label={`${open ? 'Hide' : 'Show'} what is inside ${label}`}
          sx={{ mr: 0.25, color: open ? 'primary.main' : 'text.secondary', '&:hover': { color: 'primary.main', bgcolor: `rgba(${brand.rgb.primary},.12)` } }}>
          {open ? <RemoveIcon fontSize="small" /> : <AddIcon fontSize="small" />}
        </IconButton>
      )}
    </Stack>
  );
}

// A product's name without the shop's own name in front: "Kurinji Roots Nilgiris Green Tea" reads
// "Nilgiris Green Tea" in the filter list, where the shop's name says nothing
const shopName = brand.logo && brand.logo.name ? `${brand.logo.name} ` : null;
const shortName = (name) => (shopName && name.startsWith(shopName) && name.length > shopName.length ? name.slice(shopName.length) : name);

// A product listed under its ticked category, with a tick box and a small photo. Ticking some of a
// category's products shows only those of that category; with none ticked, all of them show.
// `level` is its category's, so the product sits one step further in.
function ProductLine({ product, level, checked, onCheck }) {
  return (
    <Stack component="label" direction="row" data-filter-product={product.name}
      sx={{
        alignItems: 'center', gap: 0.75, borderRadius: 1.5, cursor: 'pointer', transition: 'background-color .2s',
        bgcolor: checked ? `rgba(${brand.rgb.primary},.06)` : 'transparent', '&:hover': { bgcolor: `rgba(${brand.rgb.primary},.08)` },
      }}>
      <Checkbox size="small" checked={checked} onChange={onCheck} data-product-tick={product.name} sx={{ p: 0.5, ml: 0.25 + (level + 1) * 1.5, flex: 'none' }} />
      {product.image && (
        <Box component="img" src={tinyPhoto(product.image)} alt="" aria-hidden loading="lazy"
          sx={{ width: 26, height: 26, borderRadius: 1, objectFit: 'cover', flex: 'none', bgcolor: 'background.default' }} />
      )}
      <Box component="span" sx={{ flex: 1, minWidth: 0, py: 0.5, pr: 1, fontSize: '.86rem', lineHeight: 1.3, color: checked ? 'primary.dark' : 'text.secondary', fontWeight: checked ? 600 : 400 }}>
        {shortName(product.name)}
      </Box>
    </Stack>
  );
}

export default function Shop() {
  const categories = useCategoryTree();
  const money = useMoney();
  const [params, setParams] = useSearchParams();
  const category = params.get('category') || '';
  // The categories ticked: one slug, or several separated by commas ("spices,tea")
  const chosen = useMemo(() => [...new Set(category.split(',').map((slug) => slug.trim()).filter(Boolean))], [category]);
  // The products ticked under their categories, by id ("?products=49,46")
  const productsParam = params.get('products') || '';
  const pickedIds = useMemo(() => new Set(productsParam.split(',').map((id) => id.trim()).filter(Boolean)), [productsParam]);
  const q = params.get('q') || '';
  const brand = params.get('brand') || '';
  const sort = params.get('sort') || 'newest';
  // A search, for the shop's Meta Pixel
  useEffect(() => { searched(q); }, [q]);

  // The brands ticked in the panel: the server lists only their products
  const [picked, setPicked] = useState([]);
  const { data: products, error, loading } = useLoad(fetchProducts, (state) => state.products.list, { category, q, sort, brand, brands: picked.join('|') });

  // Changing category, search or sort must not flash an empty page: the last list that
  // loaded stays on screen (dimmed) until the next one arrives. `id` counts the swaps.
  const [shown, setShown] = useState({ products: null, id: 0 });
  useEffect(() => {
    if (products) setShown((last) => (last.products === products ? last : { products, id: last.id + 1 }));
  }, [products]);
  const list = products || shown.products;
  const switching = !!list && (loading || products !== shown.products);

  // Which ticked category each product loaded is listed under: the deepest one on its way (a
  // product of Tea › Green Tea goes under Green Tea when both are ticked). None when no category is.
  const ownerOf = (p) => [p.category_slug, p.parent_category_slug, p.top_category_slug].find((slug) => slug && chosen.includes(slug)) || null;
  const byOwner = useMemo(() => {
    const lists = new Map();
    for (const p of list || []) { const slug = ownerOf(p); if (slug) lists.set(slug, [...(lists.get(slug) || []), p]); }
    for (const each of lists.values()) each.sort((a, b) => a.name.localeCompare(b.name));
    return lists;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, chosen]);
  const ticked = (p) => pickedIds.has(String(p.id));
  // The categories with some of their products ticked: each shows only those
  const narrowedIn = useMemo(() => new Set([...byOwner].filter(([, each]) => each.some(ticked)).map(([slug]) => slug)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [byOwner, pickedIds]);
  const productsTicked = (list || []).filter((p) => ticked(p) && narrowedIn.has(ownerOf(p))).length;

  // The way down to the open category: [category, group, kind], as far as it goes (one category only)
  const path = categoryPath(categories, chosen.length === 1 ? chosen[0] : '');
  const current = path[path.length - 1];
  // Several ticked: each one's way down, so their lines are open and marked, and their names
  const ways = chosen.map((slug) => categoryPath(categories, slug)).filter((way) => way.length);
  const onWay = new Set(ways.flat());
  const pickedNodes = ways.map((way) => way[way.length - 1]);
  const names = pickedNodes.length > 3 ? `${pickedNodes.length} categories`
    : pickedNodes.length > 1 ? `${pickedNodes.slice(0, -1).map((c) => c.name).join(', ')} & ${pickedNodes[pickedNodes.length - 1].name}` : '';
  const here = current ? current.name : names;
  const title = q ? `Results for “${q}”` : brand ? (here ? `${brand} · ${here}` : brand) : here || 'All products';

  // Price and availability narrow the list that is already loaded, so they answer at once.
  // `price` is [from, to] in whole rupees, or null while it has not been touched.
  const [price, setPrice] = useState(null);
  const [inStock, setInStock] = useState(false);
  const [onOffer, setOnOffer] = useState(false);
  const [brandSearch, setBrandSearch] = useState('');
  const [drawer, setDrawer] = useState(false);
  // Categories opened or closed by hand with their + / − button: { id: true | false }
  const [toggled, setToggled] = useState({});
  // Another category, brand or search starts without the previous one's filters
  useEffect(() => { setPrice(null); setInStock(false); setOnOffer(false); setPicked([]); setBrandSearch(''); }, [category, q, brand]);

  // The brands of this page's products (its category and search), most products first, asked of
  // the server, and again as the shopper types in the brand search: { brands: [{ name, count }], all }
  const [brandsFound, setBrandsFound] = useState(null);
  const brandTyped = brandSearch.trim();
  useEffect(() => {
    if (brand || !shopCopy.brands) return undefined;
    let live = true;
    const wait = setTimeout(() => {
      listBrands({ category, q, search: brandTyped })
        .then((found) => { if (live) setBrandsFound({ ...found, for: `${category}|${q}` }); })
        .catch(() => { if (live) setBrandsFound(null); });
    }, brandTyped ? 250 : 0);
    return () => { live = false; clearTimeout(wait); };
  }, [category, q, brand, brandTyped]);
  const brandsHere = brandsFound && brandsFound.for === `${category}|${q}` ? brandsFound : { brands: [], all: 0 };

  // The prices of the products loaded, in whole rupees: from the cheapest (rounded down) to the
  // dearest (rounded up). A product with sizes counts at its lowest price, as its card shows it.
  const [bottom, top] = useMemo(() => {
    const prices = (list || []).map((p) => p.price).filter((n) => Number.isFinite(n));
    return prices.length ? [Math.floor(Math.min(...prices) / 100), Math.ceil(Math.max(...prices) / 100)] : [0, 0];
  }, [list]);
  const within = (n) => Math.min(Math.max(n, bottom), top);
  const range = price ? [within(price[0]), within(price[1])] : [bottom, top];
  const narrowed = range[0] > bottom || range[1] < top;
  const visible = useMemo(() => (list || []).filter((p) => (!inStock || p.stock > 0) && (!onOffer || discountOf(p) > 0)
    && p.price >= range[0] * 100 && p.price <= range[1] * 100 && (!narrowedIn.has(ownerOf(p)) || ticked(p))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [list, inStock, onOffer, range[0], range[1], narrowedIn, pickedIds]);
  // The filters that narrow the loaded list here, the products ticked among them (the brands
  // ticked are listed by the server)
  const narrowing = (narrowed ? 1 : 0) + (inStock ? 1 : 0) + (onOffer ? 1 : 0) + (productsTicked ? 1 : 0);
  const active = narrowing + picked.length;
  // Tick or untick a product under its category: the address keeps them ("?products=49,46")
  const pickProducts = (ids) => {
    const next = new URLSearchParams(params);
    if (ids.length) next.set('products', ids.join(',')); else next.delete('products');
    setParams(next);
  };
  const toggleProduct = (p) => pickProducts(ticked(p) ? [...pickedIds].filter((id) => id !== String(p.id)) : [...pickedIds, String(p.id)]);
  const clear = () => { setPrice(null); setInStock(false); setOnOffer(false); setPicked([]); if (pickedIds.size) pickProducts([]); };
  const toggleBrand = (name) => setPicked((now) => (now.includes(name) ? now.filter((b) => b !== name) : [...now, name]));
  // Tick or untick a category: the page then shows all the categories ticked together
  const showCategories = (slugs) => {
    const next = new URLSearchParams(params);
    if (slugs.length) next.set('category', slugs.join(',')); else next.delete('category');
    // Products ticked under a category no longer ticked are let go
    const still = (list || []).filter((p) => ticked(p) && [p.category_slug, p.parent_category_slug, p.top_category_slug].some((slug) => slug && slugs.includes(slug))).map((p) => String(p.id));
    if (still.length) next.set('products', still.join(',')); else next.delete('products');
    setParams(next);
  };
  const toggleCategory = (slug) => showCategories(chosen.includes(slug) ? chosen.filter((s) => s !== slug) : [...chosen, slug]);

  // The link to the same page without the brand, for the "x" on the brand chip
  const withoutBrand = (() => { const next = new URLSearchParams(params); next.delete('brand'); const rest = next.toString(); return rest ? `/shop?${rest}` : '/shop'; })();

  // A category and what is directly inside it. It is open while it is on the way to a category
  // ticked, unless its + / − was used: then that choice stands.
  const branch = (node, level) => {
    const hasInside = node.children.length > 0;
    const open = hasInside && (node.id in toggled ? toggled[node.id] : onWay.has(node));
    return (
      <Box key={node.id}>
        <CategoryLine level={level} to={`/shop?category=${node.slug}`} label={node.name} active={chosen.includes(node.slug)} onPick={closeDrawer}
          checked={chosen.includes(node.slug)} onCheck={() => toggleCategory(node.slug)}
          open={open} onToggle={hasInside ? () => setToggled({ ...toggled, [node.id]: !open }) : undefined} />
        {/* Ticked, its products, to show only some of them (when it has more than one). A long
            list scrolls in its own box, so the categories after it stay near. */}
        {(byOwner.get(node.slug) || []).length > 1 && (
          <Box data-category-products={node.name} sx={{ pb: 0.25, ...(byOwner.get(node.slug).length > 8 ? { maxHeight: 300, overflowY: 'auto', scrollbarWidth: 'thin' } : {}) }}>
            {byOwner.get(node.slug).map((p) => <ProductLine key={p.id} product={p} level={level} checked={ticked(p)} onCheck={() => toggleProduct(p)} />)}
          </Box>
        )}
        <Collapse in={open} unmountOnExit>
          {node.children.map((child) => branch(child, level + 1))}
        </Collapse>
      </Box>
    );
  };

  function setSort(value) {
    const next = new URLSearchParams(params);
    next.set('sort', value);
    setParams(next);
  }

  const closeDrawer = () => setDrawer(false);
  const filters = (
    <Box data-filters>
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', px: 2, py: 1.5 }}>
        <Typography variant="h2" sx={{ fontSize: '1.15rem' }}>Filters</Typography>
        {active > 0 && <Button size="small" onClick={clear} sx={{ mr: -1 }}>Clear all</Button>}
      </Stack>

      <FilterSection title="Categories">
        <CategoryLine to="/shop" label="All products" active={!category && !q && !brand} onPick={closeDrawer}
          checked={!chosen.length} onCheck={() => showCategories([])} />
        {categories.map((c) => branch(c, 0))}
      </FilterSection>

      {/* Brands among the products shown. Opened through a brand link, the brand is already fixed. */}
      {shopCopy.brands && !brand && brandsHere.all > 0 && (
        <FilterSection title="Brands">
          {brandsHere.all > 8 && (
            <TextField value={brandSearch} onChange={(event) => setBrandSearch(event.target.value)} placeholder="Search brands" sx={{ mb: 1 }} slotProps={{ htmlInput: { 'aria-label': 'Search brands' } }} />
          )}
          <Box sx={{ maxHeight: 216, overflowY: 'auto', scrollbarWidth: 'thin' }} data-brand-list>
            {brandTyped && !brandsHere.brands.length && <Typography variant="body2" color="text.secondary" sx={{ py: 0.5 }}>No brand found</Typography>}
            {brandsHere.brands.map(({ name, count }) => (
              <FormControlLabel key={name} sx={{ display: 'flex', ml: -0.75, mr: 0 }} data-filter-brand={name}
                label={<Box component="span" sx={{ fontSize: '.92rem' }}>{name} <Box component="span" sx={{ color: 'text.secondary' }}>({count})</Box></Box>}
                control={<Checkbox size="small" checked={picked.includes(name)} onChange={() => toggleBrand(name)} sx={{ py: 0.5 }} />} />
            ))}
          </Box>
        </FilterSection>
      )}

      <FilterSection title="Price">
        {/* Nothing to slide when every product here costs the same */}
        {top > bottom && (
          <Box sx={{ px: 1 }}>
            <Slider value={range} min={bottom} max={top} step={top - bottom > 200 ? 10 : 1} disableSwap onChange={(event, value) => setPrice(value)}
              getAriaLabel={(index) => (index === 0 ? 'Lowest price' : 'Highest price')} valueLabelDisplay="auto" valueLabelFormat={(value) => money(value * 100)} />
          </Box>
        )}
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <Box data-price-from sx={{ flex: 1, px: 1.25, py: 0.75, borderRadius: 2, border: 1, borderColor: 'divider', fontWeight: 600, fontSize: '.9rem' }}>{money(range[0] * 100)}</Box>
          <Typography color="text.secondary">to</Typography>
          <Box data-price-to sx={{ flex: 1, px: 1.25, py: 0.75, borderRadius: 2, border: 1, borderColor: 'divider', fontWeight: 600, fontSize: '.9rem' }}>{money(range[1] * 100)}</Box>
        </Stack>
      </FilterSection>

      <FilterSection title="Availability">
        <FormControlLabel label="In stock only" sx={{ ml: -0.75 }}
          control={<Checkbox name="in_stock" size="small" checked={inStock} onChange={(event) => setInStock(event.target.checked)} />} />
      </FilterSection>

      <FilterSection title="Offers">
        <FormControlLabel label="On offer only" sx={{ ml: -0.75 }}
          control={<Checkbox name="on_offer" size="small" checked={onOffer} onChange={(event) => setOnOffer(event.target.checked)} />} />
      </FilterSection>
    </Box>
  );

  return (
    <Box sx={{ display: 'grid', gap: flat ? 5 : 3, alignItems: 'start', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: '264px minmax(0, 1fr)' } }}>
      {/* Computers: the filters stay at the side */}
      <Box component="aside" aria-label="Filters" sx={{ ...(flat ? FLAT_ASIDE : { ...panel, borderRadius: 4 }), overflow: 'hidden', display: { xs: 'none', md: 'block' }, position: 'sticky', top: 150, maxHeight: 'calc(100vh - 170px)', overflowY: 'auto' }}>
        {filters}
      </Box>
      {/* Phones and tablets: the same filters slide in */}
      <Drawer anchor="left" open={drawer} onClose={closeDrawer} sx={{ display: { md: 'none' }, '& .MuiDrawer-paper': { width: 300, maxWidth: '88vw' } }}>
        <Stack direction="row" sx={{ justifyContent: 'flex-end', px: 1, pt: 1 }}><IconButton aria-label="Close filters" onClick={closeDrawer}><CloseIcon /></IconButton></Stack>
        {filters}
        <Box sx={{ p: 2 }}><Button variant="contained" fullWidth onClick={closeDrawer}>Show {visible.length} product{visible.length === 1 ? '' : 's'}</Button></Box>
      </Drawer>

      <Box sx={{ minWidth: 0 }}>
        <Stack direction="row" data-shop-head sx={{ ...(flat ? FLAT_HEAD : { ...panel, borderRadius: 4, px: { xs: 2, sm: 2.5 }, py: 1.75, mb: 2.5 }), alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', columnGap: 2, rowGap: 1.5 }}>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="h1" sx={{ fontSize: flat ? { xs: '1.9rem', md: '2.6rem' } : { xs: '1.35rem', md: '1.6rem' }, overflowWrap: 'anywhere' }}>{title}</Typography>
            <Typography variant="body2" color="text.secondary" data-shop-count>
              {list ? `${visible.length} product${visible.length === 1 ? '' : 's'}${narrowing ? ` of ${list.length}` : ''}` : 'Loading…'}
              {path.length > 1 ? ` in ${path.slice(0, -1).map((c) => c.name).join(' › ')}` : ''}
            </Typography>
            {/* The category's own words (Admin › Categories: "Description in Google"), on its own page */}
            {current && !q && !brand && current.seo_description && (
              <Typography variant="body2" color="text.secondary" data-category-intro sx={{ mt: 0.75, maxWidth: 720 }}>{current.seo_description}</Typography>
            )}
            {pickedNodes.length > 1 && (
              <Stack direction="row" data-category-chips sx={{ flexWrap: 'wrap', gap: 0.75, mt: 0.75 }}>
                {pickedNodes.map((c) => <Chip key={c.id} size="small" color="primary" variant="outlined" label={c.name} onDelete={() => toggleCategory(c.slug)} deleteIcon={<CloseIcon />} />)}
              </Stack>
            )}
            {brand && <Chip size="small" color="primary" variant="outlined" label={`Brand: ${brand}`} data-brand-chip component={RouterLink} to={withoutBrand} clickable onDelete={() => {}} deleteIcon={<CloseIcon />} sx={{ mt: 0.75 }} />}
          </Box>
          <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center' }}>
            <Badge badgeContent={active} color="secondary" sx={{ display: { md: 'none' } }}>
              <Button variant="outlined" startIcon={<TuneIcon />} onClick={() => setDrawer(true)} data-open-filters>Filters</Button>
            </Badge>
            <TextField select label="Sort by" value={sort} onChange={(e) => setSort(e.target.value)} fullWidth={false} sx={{ minWidth: { xs: 150, sm: 190 } }}>
              {SORTS.map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
            </TextField>
          </Stack>
        </Stack>

        <Stack sx={{ minHeight: { xs: 260, md: 380 } }}>
          {error && <ErrorAlert>{error.message}</ErrorAlert>}
          {/* Placeholders only on the very first load; after that the old list stays until the new one is ready */}
          {!list && !error && <ProductGridSkeleton count={6} columns={3} />}
          {list && (
            <Box key={shown.id} aria-busy={switching}
              sx={{ animation: `settle .45s ${ease}`, transition: 'opacity .2s, filter .2s', opacity: switching ? 0.45 : 1, filter: switching ? 'saturate(.6)' : 'none', pointerEvents: switching ? 'none' : 'auto' }}>
              {list.length === 0 && <EmptyState icon={<SearchOffIcon />} text="No products found." to="/shop" action="View all products" />}
              {list.length > 0 && visible.length === 0 && (
                <Stack sx={{ alignItems: 'center' }}>
                  <EmptyState icon={<SearchOffIcon />} text="No products match these filters." />
                  <Button variant="contained" onClick={clear} sx={{ mt: -4 }}>Clear filters</Button>
                </Stack>
              )}
              {visible.length > 0 && <ProductGrid products={visible} reveal={false} columns={3} />}
            </Box>
          )}
        </Stack>
      </Box>
    </Box>
  );
}
