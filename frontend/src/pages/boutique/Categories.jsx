// Kurinji Roots' collections page: the round collection badges, and what is inside each one
import { Link as RouterLink } from 'react-router';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import ParkOutlinedIcon from '@mui/icons-material/ParkOutlined';
import { useCategoryTree } from '../../hooks.js';
import { EmptyState } from '../../components/ui.jsx';
import { CollectionBadges, SectionHeading } from '../../components/boutique/parts.jsx';
import { flatCategories } from '../../utils/format.js';
import { displayFont } from '../../theme.js';

export default function Categories() {
  const categories = useCategoryTree();
  if (categories.length === 0) {
    return <EmptyState icon={<ParkOutlinedIcon />} title="No collections yet" to="/shop" action="Browse all products" />;
  }
  const withInside = categories.filter((c) => c.children.length);

  return (
    <>
      <SectionHeading as="h1" eyebrow="Collections" title="Everything from the hills" text="Choose a collection to see what is in it." />
      <CollectionBadges categories={categories} />

      {withInside.length > 0 && (
        <Box sx={{ mt: { xs: 7, md: 10 }, display: 'grid', gap: { xs: 3.5, md: 5 }, gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' } }}>
          {withInside.map((c) => (
            <Box key={c.id} sx={{ borderTop: 1, borderColor: 'divider', pt: 2.5 }}>
              <Link component={RouterLink} to={`/shop?category=${c.slug}`} underline="hover" color="text.primary" sx={{ fontFamily: displayFont, fontWeight: 600, fontSize: '1.35rem' }}>{c.name}</Link>
              <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap', gap: 1, mt: 1.75 }}>
                {flatCategories(c.children).map((child) => (
                  <Chip key={child.id} component={RouterLink} to={`/shop?category=${child.slug}`} clickable variant="outlined" label={child.name}
                    sx={{ borderColor: 'divider', bgcolor: 'background.paper', '&:hover': { borderColor: 'primary.light', color: 'primary.main' } }} />
                ))}
              </Stack>
            </Box>
          ))}
        </Box>
      )}
    </>
  );
}
