// A password box with an eye button that shows what was typed, so it can be checked before
// signing in. Takes everything a TextField does (without `type`).
import { useState } from 'react';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import TextField from '@mui/material/TextField';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined';

export default function PasswordField({ slotProps = {}, ...props }) {
  const [shown, setShown] = useState(false);
  return (
    <TextField
      {...props}
      type={shown ? 'text' : 'password'}
      slotProps={{
        ...slotProps,
        // Shown as text, phones should not capitalise or correct it
        htmlInput: { autoCapitalize: 'off', autoCorrect: 'off', spellCheck: false, ...slotProps.htmlInput },
        input: {
          ...slotProps.input,
          endAdornment: (
            <InputAdornment position="end">
              <IconButton edge="end" onClick={() => setShown(!shown)} onMouseDown={(event) => event.preventDefault()}
                aria-label={shown ? 'Hide password' : 'Show password'} aria-pressed={shown} title={shown ? 'Hide password' : 'Show password'} data-show-password>
                {shown ? <VisibilityOffOutlinedIcon /> : <VisibilityOutlinedIcon />}
              </IconButton>
            </InputAdornment>
          ),
        },
      }}
    />
  );
}
