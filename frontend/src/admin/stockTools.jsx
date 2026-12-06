// What the stock and accounts pages share: the shop's options (payment methods, expense
// categories, GST), the list of what is in stock to choose from, quantities and amounts as
// they are typed and shown, and the fields of a payment.
import { useCallback, useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import ListSubheader from '@mui/material/ListSubheader';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { getAccountOptions, getStock } from '../services/adminService.js';
import { currentStore } from '../site.js';

export const KG = 'kg';

// Today in India, as the days of the accounts are: "2026-12-06"
export const todayIndia = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);

// "12.50" from 1250 paise, for a field to start with ('' for nothing)
export const rupees = (minor) => (minor ? (minor / 100).toFixed(2).replace(/\.00$/, '') : '');

// A quantity as it reads: "2.5 kg", "40 packs", "120 pcs"
export function qtyText(qty, unit, word = 'pcs') {
  if (unit === KG) return `${Number((qty / 1000).toFixed(3))} kg`;
  return `${qty} ${qty === 1 && word === 'packs' ? 'pack' : word}`;
}
// What a cost or price is for: "/kg" or " each"
export const per = (unit) => (unit === KG ? '/kg' : ' each');

// How to name something in stock: "item:4", "product:12", "product:12:3"
export const refOfItem = (item) => `item:${item.id}`;
export const refOfProduct = (row) => (row.variant_id === null || row.variant_id === undefined ? `product:${row.product_id}` : `product:${row.product_id}:${row.variant_id}`);

// The shop's options, loaded once for each shop
const optionsCache = new Map();
export function useAccountOptions() {
  const store = currentStore();
  const [options, setOptions] = useState(() => optionsCache.get(store) || null);
  useEffect(() => {
    if (optionsCache.has(store)) return;
    getAccountOptions().then((loaded) => { optionsCache.set(store, loaded); setOptions(loaded); }).catch(() => {});
  }, [store]);
  return options;
}

// The stock page's data (what is in stock, its cost and value), with reload()
export function useStock() {
  const [state, setState] = useState({ data: null, error: null });
  const reload = useCallback(() => {
    getStock().then((data) => setState({ data, error: null })).catch((error) => setState((before) => ({ ...before, error })));
  }, []);
  useEffect(reload, [reload]);
  return { ...state, reload };
}

// Everything in stock as choices: [{ ref, kind, group, name, label, unit, stock, cost, price, tax_rate }]
// `kinds`: which to offer, of 'loose', 'material' and 'product'
export function stockChoices(stock, kinds = ['loose', 'material', 'product']) {
  if (!stock) return [];
  const choices = [];
  for (const item of stock.items) {
    if (!item.active || !kinds.includes(item.kind)) continue;
    choices.push({ ref: refOfItem(item), kind: item.kind, group: item.kind === 'loose' ? 'Loose stock (by kg)' : 'Packing materials', name: item.name, label: '', unit: item.unit, stock: item.stock, cost: item.cost, price: null, tax_rate: null });
  }
  if (kinds.includes('product')) {
    for (const row of stock.products) {
      choices.push({ ref: refOfProduct(row), kind: 'product', group: 'Products (packs)', name: row.name, label: row.label, unit: 'pcs', stock: row.stock, cost: row.cost, price: row.price, tax_rate: row.tax_rate, active: row.active });
    }
  }
  return choices;
}
export const choiceName = (c) => (c ? `${c.name}${c.label ? ` · ${c.label}` : ''}` : '');

// A dropdown of things in stock, grouped, each with what is in stock
export function StockSelect({ choices, value, onChange, label = 'Item', error, helperText, showStock = true, ...props }) {
  const groups = [...new Set(choices.map((c) => c.group))];
  return (
    <TextField select label={label} value={value || ''} onChange={(event) => onChange(event.target.value)} error={!!error} helperText={error || helperText} fullWidth {...props}
      slotProps={{ select: { MenuProps: { slotProps: { paper: { sx: { maxHeight: 420 } } } } } }}>
      {!choices.length && <MenuItem value="" disabled>Nothing in stock yet</MenuItem>}
      {groups.flatMap((group) => [
        <ListSubheader key={`g-${group}`}>{group}</ListSubheader>,
        ...choices.filter((c) => c.group === group).map((c) => (
          <MenuItem key={c.ref} value={c.ref}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, width: '100%' }}>
              <span>{choiceName(c)}</span>
              {showStock && <Typography component="span" variant="body2" sx={{ color: c.stock > 0 ? 'text.secondary' : 'error.main' }}>{qtyText(c.stock, c.unit, c.kind === 'product' ? 'packs' : 'pcs')}</Typography>}
            </Box>
          </MenuItem>
        )),
      ])}
    </TextField>
  );
}

// How it was paid
export function MethodSelect({ methods, value, onChange, label = 'Paid by', ...props }) {
  return (
    <TextField select label={label} value={value} onChange={(event) => onChange(event.target.value)} {...props}>
      {Object.entries(methods || { cash: 'Cash' }).map(([key, name]) => <MenuItem key={key} value={key}>{name}</MenuItem>)}
    </TextField>
  );
}

// Paid, part paid or due, as a chip
export function PaidChip({ record, money }) {
  if (record.paid >= record.total) return <Chip size="small" color="success" variant="outlined" label="Paid" />;
  return <Chip size="small" color={record.paid > 0 ? 'warning' : 'error'} variant="outlined" label={`${money(record.total - record.paid)} due`} />;
}

// The names of what a bill or sale holds: "Darmona tea, 100 g pouch +2 more"
export function linesText(lines, most = 2) {
  const names = (lines || []).map((l) => `${l.name}${l.label ? ` ${l.label}` : ''}`);
  return names.length > most ? `${names.slice(0, most).join(', ')} +${names.length - most} more` : names.join(', ');
}

// The value typed for a field, from a 422 answer's `errors` (lines are "lines.0", "lines.1"…)
export const fieldErrors = (err) => (err && err.data && err.data.errors) || {};
