import SearchOffIcon from '@mui/icons-material/SearchOff';
import { EmptyState } from '../components/ui.jsx';

export default function NotFound() {
  return (
    <EmptyState icon={<SearchOffIcon />} title="Page not found" text="The page you are looking for does not exist."
      to="/" action="Back to the store" />
  );
}
