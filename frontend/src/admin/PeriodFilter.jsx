// A period of days for a list or for figures (asked for on 31 Dec 2026: a date filter, with days of
// one's own, wherever one is needed): all dates, today, the last 7 days, this or last month, this or
// last financial year (India's runs from 1 April to 31 March), or days of one's own (From and To).
// The days are India's, as the server counts them (?from and ?to: utils/listQuery.js).
import { useState } from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import IconButton from '@mui/material/IconButton';
import Popover from '@mui/material/Popover';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha, getContrastRatio } from '@mui/material/styles';
import CalendarMonthOutlinedIcon from '@mui/icons-material/CalendarMonthOutlined';
import CheckIcon from '@mui/icons-material/Check';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import EventOutlinedIcon from '@mui/icons-material/EventOutlined';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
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

// Days of one's own: the chosen days in a tinted pill, which opens a calendar of the shop's own (asked
// for on 31 Dec 2026: the browser's date picker "need to change") to pick the first and the last day
export function CustomRange({ value, onChange, ...props }) {
  const [anchor, setAnchor] = useState(null);
  const words = value.from && value.to ? rangeWords(value.from, value.to) : 'Choose the days';
  return (
    <>
      <ButtonBase onClick={(event) => setAnchor(event.currentTarget)} aria-haspopup="dialog" aria-expanded={!!anchor} aria-label={`Days chosen: ${words}. Change them`} data-custom-range {...props}
        sx={{ ml: 0.5, height: 32, pl: 1.25, pr: 1, gap: 0.75, borderRadius: 99, border: 1, borderColor: anchor ? 'primary.main' : 'transparent', bgcolor: look.well, color: 'primary.dark',
          fontFamily: 'inherit', fontSize: '.84rem', fontWeight: 600, whiteSpace: 'nowrap', transition: 'border-color .15s', '&:hover': { borderColor: 'primary.light' },
          '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 } }}>
        <EventOutlinedIcon sx={{ fontSize: 17 }} aria-hidden="true" />
        <span data-range-words>{words}</span>
        <ExpandMoreIcon sx={{ fontSize: 18, transition: 'transform .15s', transform: anchor ? 'rotate(180deg)' : 'none' }} aria-hidden="true" />
      </ButtonBase>
      <Popover open={!!anchor} anchorEl={anchor} onClose={() => setAnchor(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }} transformOrigin={{ vertical: 'top', horizontal: 'left' }}
        slotProps={{ paper: { sx: { mt: 1, borderRadius: '16px', border: `1px solid ${look.line}`, boxShadow: look.shadowLifted } } }}>
        <RangeCalendar value={value} onPick={(days) => { onChange(days); setAnchor(null); }} />
      </Popover>
    </>
  );
}

// ---- The calendar: two months side by side (one on a phone), Monday first, India's days ----
const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const utcDay = (day) => new Date(`${day}T00:00:00Z`);
const dayWords = (day) => utcDay(day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
// "1 Dec 2026 – 31 Dec 2026", or the one day
const rangeWords = (from, to) => (from === to ? dayWords(from) : `${dayWords(from)} – ${dayWords(to)}`);
// The first day of the month `n` months after the one `day` is in
const monthAfter = (day, n) => { const [y, m] = day.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10); };
const daysBetween = (from, to) => Math.round((utcDay(to) - utcDay(from)) / 86400000) + 1;

// A click on a day starts the days, a second ends them (the earlier day first, whichever came first);
// pointing at days in between shows them. Days after today cannot be chosen.
function RangeCalendar({ value, onPick }) {
  const today = todayIndia();
  const [start, setStart] = useState(null);
  const [pointed, setPointed] = useState(null);
  // The months shown: the last chosen day's month and the one before it (this month, with none)
  const [first, setFirst] = useState(() => monthAfter(value.to && value.to <= today ? value.to : today, -1));
  let [a, b] = start ? [start, pointed || start] : [value.from, value.to];
  if (a && b && a > b) [a, b] = [b, a];
  const pick = (day) => {
    if (!start) { setStart(day); return; }
    const [from, to] = day < start ? [day, start] : [start, day];
    setStart(null);
    onPick({ from, to });
  };
  const second = monthAfter(first, 1);
  const lastMonth = monthAfter(today, 0);
  // A phone shows the later month only, with both arrows
  const month = (shown, { back, phoneBack, ahead, sx }) => (
    <Month month={shown} a={a} b={b} today={today} onPick={pick} onPoint={setPointed} sx={sx}
      back={back || phoneBack ? { go: () => setFirst(monthAfter(first, -1)), phoneOnly: !!phoneBack } : null}
      ahead={ahead ? { go: () => setFirst(monthAfter(first, 1)), can: monthAfter(second, 1) <= lastMonth } : null} />
  );
  return (
    <Box sx={{ p: 2, pb: 1.5 }} data-range-calendar onMouseLeave={() => setPointed(null)}>
      <Stack direction="row" sx={{ gap: 3 }}>
        {month(first, { back: true, sx: { display: { xs: 'none', sm: 'block' } } })}
        {month(second, { ahead: true, phoneBack: true })}
      </Stack>
      <Typography aria-live="polite" sx={{ mt: 1.25, pt: 1.25, borderTop: `1px solid ${look.line}`, fontSize: '.82rem', color: 'text.secondary' }} data-range-note>
        {start ? <><b>{dayWords(start)}</b>: now pick the last day</> : a && b ? <><b>{rangeWords(a, b)}</b> · {daysBetween(a, b)} day{daysBetween(a, b) === 1 ? '' : 's'}</> : 'Pick the first day'}
      </Typography>
    </Box>
  );
}

// One month: its name between the arrows, the days of the week, and its days; the chosen days a band
// of the shop's tint, the first and the last filled in its colour, today ringed
function Month({ month, a, b, today, onPick, onPoint, back, ahead, sx }) {
  const [y, m] = month.split('-').map(Number);
  const lead = (utcDay(month).getUTCDay() + 6) % 7;
  const days = Array.from({ length: lastDay(y, m) }, (_, n) => `${month.slice(0, 8)}${pad(n + 1)}`);
  const arrow = (label, icon, onClick, disabled, extra) => (
    <IconButton size="small" aria-label={label} onClick={onClick} disabled={disabled} sx={{ width: 32, height: 32, ...extra }}>{icon}</IconButton>
  );
  return (
    <Box sx={sx}>
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 1, minHeight: 32 }}>
        {back && arrow('The month before', <ChevronLeftIcon fontSize="small" />, back.go, false, back.phoneOnly ? { display: { sm: 'none' } } : {})}
        {(!back || back.phoneOnly) && <Box sx={{ width: 32, display: back ? { xs: 'none', sm: 'block' } : 'block' }} />}
        <Typography sx={{ fontWeight: 700, fontSize: '.92rem' }}>{utcDay(month).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</Typography>
        {ahead ? arrow('The month after', <ChevronRightIcon fontSize="small" />, ahead.go, !ahead.can) : <Box sx={{ width: 32 }} />}
      </Stack>
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, 40px)', rowGap: 0.5 }}>
        {WEEKDAYS.map((name) => <Typography key={name} sx={{ textAlign: 'center', fontSize: '.72rem', fontWeight: 600, color: 'text.secondary', pb: 0.5 }}>{name}</Typography>)}
        {Array.from({ length: lead }, (_, n) => <Box key={`lead${n}`} />)}
        {days.map((day) => {
          const inside = !!(a && b && day >= a && day <= b);
          const edge = day === a || day === b;
          const later = day > today;
          return (
            <Box key={day} sx={{ display: 'flex', justifyContent: 'center', bgcolor: inside ? look.well : 'transparent',
              borderRadius: a === b && edge ? 99 : day === a ? '99px 0 0 99px' : day === b ? '0 99px 99px 0' : 0 }}>
              <ButtonBase onClick={() => onPick(day)} onMouseEnter={() => onPoint(day)} disabled={later} aria-pressed={edge} data-day={day}
                aria-label={utcDay(day).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}
                sx={{ width: 36, height: 36, borderRadius: 99, fontFamily: 'inherit', fontSize: '.85rem', fontVariantNumeric: 'tabular-nums', fontWeight: edge ? 700 : 500,
                  color: edge ? '#fff' : later ? 'text.disabled' : 'text.primary', bgcolor: edge ? filled : 'transparent',
                  boxShadow: day === today && !edge ? (theme) => `inset 0 0 0 1.5px ${theme.palette.primary.main}` : 'none',
                  '&:hover': edge ? {} : { bgcolor: (theme) => alpha(theme.palette.primary.main, 0.12) },
                  '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 1 } }}>
                {Number(day.slice(8))}
              </ButtonBase>
            </Box>
          );
        })}
      </Box>
    </Box>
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
