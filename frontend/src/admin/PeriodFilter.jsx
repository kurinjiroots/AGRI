// A period of days for a list or for figures (asked for on 31 Dec 2026: a date filter, with days of
// one's own, wherever one is needed): all dates, today, the last 7 days, this or last month, this or
// last financial year (India's runs from 1 April to 31 March), or days of one's own (From and To).
// The days are India's, as the server counts them (?from and ?to: utils/listQuery.js).
import { useState } from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { getContrastRatio } from '@mui/material/styles';
import CalendarMonthOutlinedIcon from '@mui/icons-material/CalendarMonthOutlined';
import CheckIcon from '@mui/icons-material/Check';
import { admin as look } from '../theme.js';
import { todayIndia } from './stockTools.jsx';

const pad = (n) => String(n).padStart(2, '0');
const lastDay = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate(); // month 1–12
const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

// The periods to choose from: { key: { label, from, to } }, in the order shown. `all`: "All dates"
// (no days at all) comes first.
export function periodChoices({ all = true } = {}) {
  const today = todayIndia();
  const [y, m] = today.split('-').map(Number);
  const prevY = m === 1 ? y - 1 : y;
  const prevM = m === 1 ? 12 : m - 1;
  const fy = m >= 4 ? y : y - 1;
  return {
    ...(all ? { all: { label: 'All dates', from: '', to: '' } } : {}),
    today: { label: 'Today', from: today, to: today },
    week: { label: 'Last 7 days', from: addDays(today, -6), to: today },
    month: { label: 'This month', from: `${y}-${pad(m)}-01`, to: today },
    last_month: { label: 'Last month', from: `${prevY}-${pad(prevM)}-01`, to: `${prevY}-${pad(prevM)}-${lastDay(prevY, prevM)}` },
    fy: { label: `This financial year (${fy}–${String(fy + 1).slice(2)})`, from: `${fy}-04-01`, to: today },
    last_fy: { label: `Last financial year (${fy - 1}–${String(fy).slice(2)})`, from: `${fy - 1}-04-01`, to: `${fy}-03-31` },
    custom: { label: 'Choose the days', from: '', to: '' },
  };
}

// Days of one's own as words: "1 Dec 2026 to 31 Dec 2026", "from 1 Dec 2026", "up to 5 Dec 2026"
export function daysInWords(from, to) {
  const day = (value) => new Date(`${value}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  if (from && to) return from === to ? day(from) : `${day(from)} to ${day(to)}`;
  if (from) return `from ${day(from)}`;
  if (to) return `up to ${day(to)}`;
  return '';
}

// The period chosen and its days: { key, setKey, custom, setCustom, choices, from, to, label }.
// `from` and `to` are '' for all dates; days of one's own come the earlier first. `label` says the
// period in words (for a downloaded report), '' for all dates.
export function usePeriod(start = 'all', options) {
  const choices = periodChoices(options);
  const [key, setKey] = useState(start in choices ? start : Object.keys(choices)[0]);
  const [custom, setCustom] = useState(() => ({ from: choices.month.from, to: choices.month.to }));
  let { from, to } = key === 'custom' ? custom : choices[key];
  if (from && to && from > to) [from, to] = [to, from];
  const label = key === 'custom' ? daysInWords(from, to) : key === 'all' ? '' : choices[key].label;
  return { key, setKey, custom, setCustom, choices, from: from || '', to: to || '', label };
}

// The look of the date filters (picked on 31 Dec 2026 from three drawn options, "C · Soft rows"): a
// chip for each period, the chosen one filled in the shop's colour with a tick, and the From and To
// of days of one's own beside them. `choices`: [[key, chip's words, its full name]].
export function PeriodChips({ value, onChange, choices, label = 'Dates', custom, onCustom, sx, customProps }) {
  return (
    <Stack direction="row" role="group" aria-label={label} data-period-filter={value} sx={{ flexWrap: 'wrap', alignItems: 'center', columnGap: 0.75, rowGap: 1, ...sx }}>
      <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', color: 'text.secondary', mr: 0.5 }}>
        <CalendarMonthOutlinedIcon sx={{ fontSize: 19 }} aria-hidden="true" />
        <Typography component="span" sx={{ fontSize: '.8rem', fontWeight: 600, whiteSpace: 'nowrap' }}>{label}</Typography>
      </Stack>
      {choices.map(([key, words, title]) => {
        const on = key === value;
        return (
          <ButtonBase key={key} onClick={() => onChange(key)} aria-pressed={on} title={title && title !== words ? title : undefined} data-period-choice={key}
            sx={{ height: 32, px: 1.6, gap: 0.5, borderRadius: 99, border: 1, fontFamily: 'inherit', fontSize: '.82rem', fontWeight: on ? 600 : 500, whiteSpace: 'nowrap', transition: 'background-color .15s, border-color .15s, color .15s',
              ...(on ? { bgcolor: filled, borderColor: filled, color: '#fff' } : { bgcolor: '#fff', borderColor: 'divider', color: 'text.primary', '&:hover': { borderColor: 'primary.light', bgcolor: look.thead } }),
              '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 } }}>
            {on && <CheckIcon sx={{ fontSize: 15, ml: -0.25 }} aria-hidden="true" />}{words}
          </ButtonBase>
        );
      })}
      {value === 'custom' && custom && onCustom && <CustomRange value={custom} onChange={onCustom} {...customProps} />}
    </Stack>
  );
}

// The chosen chip's colour: the shop's own, or its darker shade where white words would be hard to read on it
const filled = (theme) => (getContrastRatio(theme.palette.primary.main, '#fff') >= 4.5 ? theme.palette.primary.main : theme.palette.primary.dark);

// The From and To of days of one's own, in a tinted pill
export function CustomRange({ value, onChange, ...props }) {
  const day = (which, title) => (
    <Box component="input" type="date" value={value[which] || ''} aria-label={title} data-period-day={which}
      onChange={(event) => onChange({ ...value, [which]: event.target.value })}
      sx={{ height: 28, px: 1.25, border: 0, borderRadius: 99, bgcolor: '#fff', color: 'text.primary', font: 'inherit', fontSize: '.84rem', fontWeight: 500, outline: 'none',
        '&:focus-visible': { boxShadow: (theme) => `0 0 0 2px ${theme.palette.primary.main}` } }} />
  );
  const word = (text) => <Typography component="span" sx={{ fontSize: '.78rem', fontWeight: 700, color: 'primary.dark' }}>{text}</Typography>;
  return (
    <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', ml: 0.5, pl: 1.5, pr: 0.5, py: 0.5, borderRadius: 99, bgcolor: look.well }} {...props}>
      {word('From')}{day('from', 'From')}{word('to')}{day('to', 'To')}
    </Stack>
  );
}

// The words on a period's chip (the full name shows on pointing at it)
const CHIP_WORDS = { all: 'All dates', today: 'Today', week: '7 days', month: 'This month', last_month: 'Last month', fy: 'This FY', last_fy: 'Last FY', custom: 'Custom' };
// periodChoices() as the chips' choices
export const chipsOf = (choices) => Object.entries(choices).map(([key, choice]) => [key, CHIP_WORDS[key] || choice.label, choice.label]);

// The chips of a list's period (usePeriod()'s), for the second row of its toolbar (TableToolbar's `dates`)
export function PeriodFilter({ period, label = 'Dates', sx }) {
  return <PeriodChips value={period.key} onChange={period.setKey} choices={chipsOf(period.choices)} label={label} custom={period.custom} onCustom={period.setCustom} sx={sx} />;
}
