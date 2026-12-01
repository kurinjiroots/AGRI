import SpaIcon from '@mui/icons-material/Spa';
import FilterHdrIcon from '@mui/icons-material/FilterHdr';
import { brand } from '../brand.js';

// The picture in the shop's logo mark: a leaf for Agro, hills for Kurinji Roots (see brand.js)
export default function BrandIcon(props) {
  return brand.mark === 'hills' ? <FilterHdrIcon {...props} /> : <SpaIcon {...props} />;
}
