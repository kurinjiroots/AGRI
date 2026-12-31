// The top of the Expenses page, "Spent on each kind", as Material cards (picked on 31 Dec 2026 from
// four shown looks): the total on a card in the shop's colour, then a card for each kind with its
// icon, the amount and a thin bar of its share. Clicking a kind shows only its expenses below.
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import AccountBalanceOutlinedIcon from '@mui/icons-material/AccountBalanceOutlined';
import BadgeOutlinedIcon from '@mui/icons-material/BadgeOutlined';
import BoltOutlinedIcon from '@mui/icons-material/BoltOutlined';
import BuildOutlinedIcon from '@mui/icons-material/BuildOutlined';
import CalculateOutlinedIcon from '@mui/icons-material/CalculateOutlined';
import CampaignOutlinedIcon from '@mui/icons-material/CampaignOutlined';
import ChairOutlinedIcon from '@mui/icons-material/ChairOutlined';
import DirectionsCarOutlinedIcon from '@mui/icons-material/DirectionsCarOutlined';
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined';
import LocalShippingOutlinedIcon from '@mui/icons-material/LocalShippingOutlined';
import MoreHorizOutlinedIcon from '@mui/icons-material/MoreHorizOutlined';
import StorefrontOutlinedIcon from '@mui/icons-material/StorefrontOutlined';
import WifiOutlinedIcon from '@mui/icons-material/WifiOutlined';
import { admin } from '../theme.js';

// Each kind keeps its colour whatever days are chosen: a chart palette's eight colours, in their
// order, that people with colour-blindness can still tell apart. The other kinds share one grey.
const SLOTS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
const ORDER = ['rent', 'salaries', 'utilities', 'courier', 'marketing', 'phone', 'packing', 'transport'];
const GREY = '#9e9e9e';
export const kindColour = (key) => { const i = ORDER.indexOf(key); return i < 0 ? GREY : SLOTS[i]; };
const ICONS = {
  rent: StorefrontOutlinedIcon, salaries: BadgeOutlinedIcon, utilities: BoltOutlinedIcon, packing: Inventory2OutlinedIcon,
  courier: LocalShippingOutlinedIcon, transport: DirectionsCarOutlinedIcon, marketing: CampaignOutlinedIcon, fees: AccountBalanceOutlinedIcon,
  phone: WifiOutlinedIcon, repairs: BuildOutlinedIcon, professional: CalculateOutlinedIcon, office: ChairOutlinedIcon,
};
// Material's raised-sheet shadows: resting, the total's card, and a card pointed at
const RAISED = {
  1: '0px 2px 1px -1px rgba(0,0,0,.2), 0px 1px 1px 0px rgba(0,0,0,.14), 0px 1px 3px 0px rgba(0,0,0,.12)',
  2: '0px 3px 1px -2px rgba(0,0,0,.2), 0px 2px 2px 0px rgba(0,0,0,.14), 0px 1px 5px 0px rgba(0,0,0,.12)',
  4: '0px 2px 4px -1px rgba(0,0,0,.2), 0px 4px 5px 0px rgba(0,0,0,.14), 0px 1px 10px 0px rgba(0,0,0,.12)',
};
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const tabular = { fontVariantNumeric: 'tabular-nums' };

// `data`: the answer of /expenses/categories; `category`: the kind picked ('' for all)
export function KindCards({ data, money, share, category, onCategory }) {
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))' }, gap: 2 }}>
      <ButtonBase onClick={() => onCategory('')} data-expense-all
        sx={{ display: 'block', textAlign: 'left', p: 2.25, borderRadius: 3, bgcolor: 'primary.main', color: 'primary.contrastText', boxShadow: RAISED[2] }}>
        <Typography sx={{ fontWeight: 600, fontSize: '.88rem', opacity: 0.85 }}>All expenses</Typography>
        <Typography sx={{ ...admin.figure, fontSize: '1.7rem', mt: 0.75 }}>{money(data.total)}</Typography>
        <Typography sx={{ fontSize: '.8rem', opacity: 0.85, mt: 0.5 }}>{plural(data.count, 'expense')}{data.gst ? ` · GST ${money(data.gst)}` : ''}</Typography>
        {category && <Typography sx={{ fontSize: '.8rem', fontWeight: 700, mt: 1, textDecoration: 'underline' }}>Show every kind</Typography>}
      </ButtonBase>
      {!data.categories.length && (
        <Box sx={{ p: 2.25, borderRadius: 3, border: '1px dashed', borderColor: 'divider', display: 'grid', alignItems: 'center' }}>
          <Typography variant="body2" color="text.secondary">Nothing spent in these days.</Typography>
        </Box>
      )}
      {data.categories.map((c) => {
        const Icon = ICONS[c.category] || MoreHorizOutlinedIcon;
        const colour = kindColour(c.category);
        const picked = category === c.category;
        return (
          <ButtonBase key={c.category} onClick={() => onCategory(picked ? '' : c.category)} data-expense-category={c.category} aria-pressed={picked}
            sx={{ display: 'block', textAlign: 'left', p: 2.25, borderRadius: 3, bgcolor: 'background.paper', boxShadow: RAISED[1], outline: '2px solid', outlineColor: picked ? 'primary.main' : 'transparent',
              opacity: category && !picked ? 0.55 : 1, transition: 'box-shadow .2s, opacity .2s', '&:hover': { boxShadow: RAISED[4] } }}>
            <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', mb: 1.5 }}>
              <Avatar sx={{ width: 40, height: 40, bgcolor: alpha(colour, 0.14), color: colour }}><Icon fontSize="small" /></Avatar>
              <Box sx={{ minWidth: 0 }}>
                <Typography noWrap sx={{ fontWeight: 600, fontSize: '.9rem' }}>{c.label}</Typography>
                <Typography variant="caption" color="text.secondary">{plural(c.count, 'expense')}{c.gst ? ` · GST ${money(c.gst)}` : ''}</Typography>
              </Box>
            </Stack>
            <Typography sx={{ fontWeight: 700, fontSize: '1.3rem', ...tabular }}>{money(c.total)}</Typography>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mt: 1 }}>
              <LinearProgress variant="determinate" value={share(c.total)} aria-label={`${share(c.total)}% of the spending`}
                sx={{ flex: 1, height: 6, borderRadius: 3, bgcolor: alpha(colour, 0.15), '& .MuiLinearProgress-bar': { bgcolor: colour, borderRadius: 3 } }} />
              <Typography variant="caption" color="text.secondary" sx={{ minWidth: 42, textAlign: 'right', ...tabular }}>{share(c.total)}%</Typography>
            </Stack>
          </ButtonBase>
        );
      })}
    </Box>
  );
}
