import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import InputBase from '@mui/material/InputBase';
import AddIcon from '@mui/icons-material/Add';
import RemoveIcon from '@mui/icons-material/Remove';

// − [ n ] + stepper that keeps the quantity between 1 and `max`
export default function QuantityInput({ value, max, onChange, label = 'Quantity' }) {
  const set = (n) => onChange(Math.max(1, Math.min(Number(n) || 1, max)));
  return (
    <Box sx={{ display: 'inline-flex', alignItems: 'center', border: 1, borderColor: 'divider', borderRadius: 99, bgcolor: 'background.paper' }}>
      <IconButton size="small" aria-label="Decrease quantity" disabled={value <= 1} onClick={() => set(value - 1)}><RemoveIcon fontSize="small" /></IconButton>
      <InputBase value={value} onChange={(e) => set(e.target.value)}
        inputProps={{ 'aria-label': label, inputMode: 'numeric', style: { textAlign: 'center', width: 36, padding: 0 } }} />
      <IconButton size="small" aria-label="Increase quantity" disabled={value >= max} onClick={() => set(value + 1)}><AddIcon fontSize="small" /></IconButton>
    </Box>
  );
}
