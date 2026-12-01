import ParkOutlinedIcon from '@mui/icons-material/ParkOutlined';
import { useCategoryTree } from '../hooks.js';
import CategoryGrid from '../components/CategoryGrid.jsx';
import { EmptyState, PageHeader } from '../components/ui.jsx';

// Every category with its subcategories
export default function Categories() {
  const categories = useCategoryTree();

  if (categories.length === 0) {
    return <EmptyState icon={<ParkOutlinedIcon />} title="No categories yet" to="/shop" action="Browse all products" />;
  }
  return (
    <>
      <PageHeader title="All categories" subtitle="Pick a category to see its products." />
      <CategoryGrid categories={categories} subcategories />
    </>
  );
}
