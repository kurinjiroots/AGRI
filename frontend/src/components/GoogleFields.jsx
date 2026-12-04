// A page's own title and description in Google, both optional: left empty, the server makes them
// (backend/src/seo.js), and what it would use shows greyed in the boxes. For the admin's categories
// and the product form.
import TextField from '@mui/material/TextField';

// Characters typed, as Google counts them (Tamil letters too)
const length = (text) => [...String(text || '').trim()].length;

export default function GoogleFields({ title, description, onChange, autoTitle, autoDescription, errors = {}, className }) {
  return (
    <>
      <TextField name="seo_title" label="Title in Google" size="medium" className={className} value={title} onChange={onChange}
        placeholder={autoTitle} slotProps={{ inputLabel: { shrink: true }, htmlInput: { maxLength: 120 } }} error={!!errors.seo_title}
        helperText={errors.seo_title || `${length(title)} characters; Google shows about 60. Empty: the grey text is used.`} />
      <TextField name="seo_description" label="Description in Google" size="medium" className={className} multiline minRows={2} value={description} onChange={onChange}
        placeholder={autoDescription} slotProps={{ inputLabel: { shrink: true }, htmlInput: { maxLength: 320 } }} error={!!errors.seo_description}
        helperText={errors.seo_description || `${length(description)} characters; Google shows about 150 to 160. Say what it is and why to buy it here.`} />
    </>
  );
}
