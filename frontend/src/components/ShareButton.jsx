import { useState } from 'react';
import IconButton from '@mui/material/IconButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Tooltip from '@mui/material/Tooltip';
import EmailOutlinedIcon from '@mui/icons-material/EmailOutlined';
import FacebookIcon from '@mui/icons-material/Facebook';
import LinkOutlinedIcon from '@mui/icons-material/LinkOutlined';
import ShareOutlinedIcon from '@mui/icons-material/ShareOutlined';
import TelegramIcon from '@mui/icons-material/Telegram';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import XIcon from '@mui/icons-material/X';
import { notifySuccess, showLink } from '../utils/alerts.js';

// Copies `text`; the old way where the clipboard can't be written to (an http page, an old browser)
async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.cssText = 'position:fixed;top:-1000px;opacity:0';
    document.body.appendChild(area);
    area.select();
    let done = false;
    try { done = document.execCommand('copy'); } catch { done = false; }
    area.remove();
    return done;
  }
}

// Shares a page (a product): the phone's own share sheet on phones and tablets, otherwise a menu of
// WhatsApp, Facebook, X, Telegram, email and copying the link. `text` is the line that goes with
// the link ("Nilgiris Mace, ₹300.00 at Kurinji Roots").
export default function ShareButton({ title, text, url, size = 'large', sx }) {
  const [anchor, setAnchor] = useState(null);

  async function open(event) {
    const button = event.currentTarget;
    const touch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    if (touch && navigator.share) {
      try {
        await navigator.share({ title, text, url });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return; // they closed the share sheet
      }
    }
    setAnchor(button);
  }

  const words = encodeURIComponent(text);
  const link = encodeURIComponent(url);
  const ways = [
    { key: 'whatsapp', label: 'WhatsApp', icon: <WhatsAppIcon sx={{ color: '#25d366' }} />, href: `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}` },
    { key: 'facebook', label: 'Facebook', icon: <FacebookIcon sx={{ color: '#1877f2' }} />, href: `https://www.facebook.com/sharer/sharer.php?u=${link}` },
    { key: 'x', label: 'X (Twitter)', icon: <XIcon sx={{ color: '#111' }} />, href: `https://twitter.com/intent/tweet?text=${words}&url=${link}` },
    { key: 'telegram', label: 'Telegram', icon: <TelegramIcon sx={{ color: '#229ed9' }} />, href: `https://t.me/share/url?url=${link}&text=${words}` },
    { key: 'email', label: 'Email', icon: <EmailOutlinedIcon />, href: `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(`${text}\n${url}`)}`, self: true },
  ];

  async function copyLink() {
    setAnchor(null);
    if (await copy(url)) notifySuccess('Link copied');
    else showLink('Copy this link', url);
  }

  return (
    <>
      <Tooltip title="Share">
        <IconButton size={size} aria-label={`Share ${title}`} aria-haspopup="menu" onClick={open} data-share
          sx={{ color: 'text.secondary', '&:hover': { color: 'primary.main' }, ...sx }}>
          <ShareOutlinedIcon fontSize="inherit" />
        </IconButton>
      </Tooltip>
      <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)} data-share-menu
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}>
        {ways.map((way) => (
          <MenuItem key={way.key} component="a" href={way.href} data-share-to={way.key} onClick={() => setAnchor(null)}
            {...(way.self ? {} : { target: '_blank', rel: 'noopener noreferrer' })}>
            <ListItemIcon>{way.icon}</ListItemIcon>
            <ListItemText>{way.label}</ListItemText>
          </MenuItem>
        ))}
        <MenuItem onClick={copyLink} data-share-to="copy">
          <ListItemIcon><LinkOutlinedIcon /></ListItemIcon>
          <ListItemText>Copy link</ListItemText>
        </MenuItem>
      </Menu>
    </>
  );
}
