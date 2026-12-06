// The "Download" button of a list or report in the admin and seller panels: what it shows as an
// Excel workbook or a PDF, built in the browser (utils/report.js). `report()` gives what to
// download when asked, maybe after loading every row of a list:
//   { title, subtitle, filename, columns, rows, rowStyle } for one table, or
//   { title, subtitle, filename, sections: [{ name, note, columns, rows, rowStyle }] } for several
import { useState } from 'react';
import { useSelector } from 'react-redux';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import GridOnOutlinedIcon from '@mui/icons-material/GridOnOutlined';
import PictureAsPdfOutlinedIcon from '@mui/icons-material/PictureAsPdfOutlined';
import { downloadReport } from '../utils/report.js';
import { notifyError } from '../utils/alerts.js';
import { brand } from '../brand.js';
import { BUSINESS_NAME, currentStore, SITE, storeLabel } from '../site.js';

// Whose report it is, at the top of each one: the shop (and which of the two, in the admin
// panel), or the seller in the seller panel
function useOwner() {
  const seller = useSelector((state) => state.seller?.seller);
  if (SITE === 'seller') return seller && !seller.house ? seller.name : BUSINESS_NAME;
  const shop = storeLabel(currentStore());
  return shop === BUSINESS_NAME ? BUSINESS_NAME : `${BUSINESS_NAME} · ${shop}`;
}

export function ExportButton({ report, label = 'Download', disabled = false, size = 'medium' }) {
  const owner = useOwner();
  const [anchor, setAnchor] = useState(null);
  const [busy, setBusy] = useState(null);

  async function download(format) {
    setAnchor(null);
    setBusy(format);
    try {
      const spec = await report();
      const sections = spec.sections || [{ name: spec.title, columns: spec.columns, rows: spec.rows, rowStyle: spec.rowStyle }];
      await downloadReport(format, { owner, accent: brand.rgb.primary.split(',').map(Number), ...spec, sections });
    } catch (err) {
      notifyError(err.message || 'The download could not be made');
    }
    setBusy(null);
  }

  return (
    <>
      <Button variant="outlined" size={size} disabled={disabled || !!busy} onClick={(event) => setAnchor(event.currentTarget)} data-export
        startIcon={busy ? <CircularProgress size={16} thickness={5} /> : <FileDownloadOutlinedIcon />} sx={{ whiteSpace: 'nowrap', flexShrink: 0, minHeight: size === 'medium' ? 44 : undefined }}>
        {busy ? 'Preparing…' : label}
      </Button>
      <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}>
        <MenuItem onClick={() => download('xlsx')} data-export-format="xlsx">
          <ListItemIcon><GridOnOutlinedIcon fontSize="small" sx={{ color: '#1d6f42' }} /></ListItemIcon>
          <ListItemText primary="Excel (.xlsx)" secondary="Every row, to sort, filter and add up" />
        </MenuItem>
        <MenuItem onClick={() => download('pdf')} data-export-format="pdf">
          <ListItemIcon><PictureAsPdfOutlinedIcon fontSize="small" sx={{ color: '#c62828' }} /></ListItemIcon>
          <ListItemText primary="PDF" secondary="To print or send" />
        </MenuItem>
      </Menu>
    </>
  );
}
