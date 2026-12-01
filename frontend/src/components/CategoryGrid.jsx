import { Link as RouterLink } from 'react-router';
import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import BugReportOutlinedIcon from '@mui/icons-material/BugReportOutlined';
import GrassOutlinedIcon from '@mui/icons-material/GrassOutlined';
import HandymanOutlinedIcon from '@mui/icons-material/HandymanOutlined';
import PetsOutlinedIcon from '@mui/icons-material/PetsOutlined';
import ScienceOutlinedIcon from '@mui/icons-material/ScienceOutlined';
import WaterDropOutlinedIcon from '@mui/icons-material/WaterDropOutlined';
import YardOutlinedIcon from '@mui/icons-material/YardOutlined';
import EmojiFoodBeverageOutlinedIcon from '@mui/icons-material/EmojiFoodBeverageOutlined';
import EmojiNatureOutlinedIcon from '@mui/icons-material/EmojiNatureOutlined';
import LocalFireDepartmentOutlinedIcon from '@mui/icons-material/LocalFireDepartmentOutlined';
import LocalFloristOutlinedIcon from '@mui/icons-material/LocalFloristOutlined';
import OpacityOutlinedIcon from '@mui/icons-material/OpacityOutlined';
import RiceBowlOutlinedIcon from '@mui/icons-material/RiceBowlOutlined';
import ShoppingBasketOutlinedIcon from '@mui/icons-material/ShoppingBasketOutlined';
import { displayFont, ease } from '../theme.js';
import { Reveal } from './motion.jsx';
import { brand } from '../brand.js';

// Picks an icon from words in the category's address, e.g. "crop-protection"
const CATEGORY_ICONS = [
  [/seed|plant|sapling/, GrassOutlinedIcon],
  [/fertili|manure|compost|nutri/, ScienceOutlinedIcon],
  [/protect|pest|insect|weed/, BugReportOutlinedIcon],
  [/irrigat|water|drip|sprink/, WaterDropOutlinedIcon],
  [/tool|equip|machin/, HandymanOutlinedIcon],
  [/feed|animal|poultry|cattle/, PetsOutlinedIcon],
  // Kurinji Roots' hill products
  [/honey|bee/, EmojiNatureOutlinedIcon],
  [/tea|coffee/, EmojiFoodBeverageOutlinedIcon],
  [/spice|pepper|cardamom|masala|clove|cinnamon/, LocalFireDepartmentOutlinedIcon],
  [/vegetable|veg|fruit|produce/, ShoppingBasketOutlinedIcon],
  [/oil|ghee/, OpacityOutlinedIcon],
  [/flower|floral/, LocalFloristOutlinedIcon],
  [/nut|millet|grain|rice|pulse/, RiceBowlOutlinedIcon],
];
export const categoryIcon = (slug) => (CATEGORY_ICONS.find(([words]) => words.test(slug)) || [null, YardOutlinedIcon])[1];

// Each tile gets its own soft colour, in turn: [background from, background to, icon and accent]
const TONES = brand.categoryTones;

// A tile per main category. `categories` is the tree from useCategoryTree().
// With `subcategories`, each tile also lists the category's subcategories (the All categories page).
export default function CategoryGrid({ categories, subcategories = false }) {
  const columns = subcategories
    ? { xs: 'repeat(2, minmax(0, 1fr))', sm: 'repeat(3, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' }
    : { xs: 'repeat(2, minmax(0, 1fr))', sm: 'repeat(3, minmax(0, 1fr))', md: 'repeat(6, minmax(0, 1fr))' };
  return (
    <Box sx={{ display: 'grid', gap: { xs: 1.5, md: 2 }, gridTemplateColumns: columns }}>
      {categories.map((c, i) => {
        const Icon = categoryIcon(c.slug);
        const [from, to, accent] = TONES[i % TONES.length];
        const children = subcategories ? c.children : [];
        return (
          <Reveal key={c.id} delay={(i % 6) * 60}>
            <Box data-category={c.slug}
              sx={{
                height: '100%', position: 'relative', overflow: 'hidden', borderRadius: 4, border: '1px solid', borderColor: `rgba(${brand.rgb.shadow},.06)`,
                background: `linear-gradient(160deg, ${from} 0%, ${to} 100%)`,
                transition: `transform .3s ${ease}, box-shadow .3s`,
                // A soft circle in the corner that grows on hover
                '&::before': { content: '""', position: 'absolute', right: -34, top: -34, width: 110, height: 110, borderRadius: '50%', bgcolor: accent, opacity: 0.1, transition: `transform .45s ${ease}` },
                '&:hover': { transform: 'translateY(-6px)', boxShadow: `0 18px 36px ${accent}33` },
                '&:hover::before': { transform: 'scale(1.7)' },
                '&:hover .category-icon': { bgcolor: accent, color: '#fff', transform: 'scale(1.08) rotate(-6deg)' },
                '&:hover .category-go': { opacity: 1, transform: 'none' },
              }}>
              <Box component={RouterLink} to={`/shop?category=${c.slug}`}
                sx={{ position: 'relative', p: { xs: 2, md: 2.25 }, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.25, textAlign: 'center', textDecoration: 'none', color: 'text.primary' }}>
                <Box className="category-icon" sx={{ display: 'grid', placeItems: 'center', width: 60, height: 60, borderRadius: 3.5, bgcolor: '#fff', color: accent, boxShadow: `0 6px 16px rgba(${brand.rgb.shadow},.08)`, transition: `background-color .25s, color .25s, transform .35s ${ease}`, '& svg': { fontSize: 30 } }}>
                  <Icon />
                </Box>
                <Typography sx={{ fontFamily: displayFont, fontWeight: 700, lineHeight: 1.25 }}>{c.name}</Typography>
                <Stack className="category-go" direction="row" spacing={0.25} sx={{ alignItems: 'center', fontSize: '.78rem', fontWeight: 600, color: accent, opacity: { xs: 1, md: 0 }, transform: { md: 'translateY(4px)' }, transition: `opacity .25s, transform .3s ${ease}`, '& svg': { fontSize: 15 } }}>
                  <span>Shop now</span> <ArrowForwardIcon />
                </Stack>
              </Box>
              {children.length > 0 && (
                <Stack spacing={0.5} sx={{ position: 'relative', px: 2, pb: 2, alignItems: 'center', textAlign: 'center' }}>
                  {children.map((child) => (
                    <Link key={child.id} component={RouterLink} to={`/shop?category=${child.slug}`} underline="hover" variant="body2" color="text.secondary">{child.name}</Link>
                  ))}
                </Stack>
              )}
            </Box>
          </Reveal>
        );
      })}
    </Box>
  );
}
