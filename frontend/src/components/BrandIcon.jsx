import SvgIcon from '@mui/material/SvgIcon';
import { brand } from '../brand.js';

// The small picture from the crown of the shop's KR monogram, in one colour: Kurinji Roots'
// five-petal kurinji bloom, Agro's three-leaf sprig (see brand/<shop>/monogram.svg).
// Takes SvgIcon's props (fontSize, sx, color).
const BLOOM = 'M12 9.6A5.18 5.18 0 0 1 12 0.4A5.18 5.18 0 0 1 12 9.6ZM14.28 11.26A5.18 5.18 0 0 1 23.03 8.42A5.18 5.18 0 0 1 14.28 11.26ZM13.41 13.94A5.18 5.18 0 0 1 18.82 21.38A5.18 5.18 0 0 1 13.41 13.94ZM10.59 13.94A5.18 5.18 0 0 1 5.18 21.38A5.18 5.18 0 0 1 10.59 13.94ZM9.72 11.26A5.18 5.18 0 0 1 0.97 8.42A5.18 5.18 0 0 1 9.72 11.26ZM12 10.3a1.7 1.7 0 1 0 0 3.4a1.7 1.7 0 1 0 0-3.4Z';
const SPRIG = 'M11.15 14.97A8.55 8.55 0 0 1 -0.3 7.82A8.55 8.55 0 0 1 11.15 14.97ZM12 14.5A8.55 8.55 0 0 1 12 1A8.55 8.55 0 0 1 12 14.5ZM12.85 14.97A8.55 8.55 0 0 1 24.3 7.82A8.55 8.55 0 0 1 12.85 14.97ZM11.1 16v6.4a.9.9 0 0 0 1.8 0V16Z';

export default function BrandIcon(props) {
  return (
    <SvgIcon {...props}>
      <path d={brand.mark === 'hills' ? BLOOM : SPRIG} />
    </SvgIcon>
  );
}
