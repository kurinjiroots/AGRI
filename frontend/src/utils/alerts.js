// SweetAlert popups in the store's colours: "are you sure?" questions and small result notes.
import Swal from 'sweetalert2';

const GREEN = '#0f766e';
const RED = '#c62828';

const base = {
  // Above Material UI dialogs and menus, so a popup opened from inside one is never hidden
  customClass: { container: 'app-alert' },
  buttonsStyling: true,
  reverseButtons: true,
  focusCancel: true,
  heightAuto: false,
};

// Asks before something that cannot be undone. Resolves to true only when the person agrees.
//   if (await confirmAction({ title: 'Delete this product?', text: '…', confirmText: 'Delete' })) …
export async function confirmAction({ title, text = '', confirmText = 'Delete', cancelText = 'Cancel', icon = 'warning', danger = true }) {
  const result = await Swal.fire({
    ...base,
    icon,
    title,
    text,
    showCancelButton: true,
    confirmButtonText: confirmText,
    cancelButtonText: cancelText,
    confirmButtonColor: danger ? RED : GREEN,
    cancelButtonColor: '#5f7170',
  });
  return result.isConfirmed;
}

// Asks for a few words before going ahead. Resolves to the text, or null when cancelled.
export async function askText({ title, label, confirmText = 'OK', cancelText = 'Cancel' }) {
  const result = await Swal.fire({
    ...base,
    title,
    input: 'textarea',
    inputLabel: label,
    inputAttributes: { maxlength: '300', 'aria-label': label },
    inputValidator: (value) => (value.trim().length < 3 ? 'Please write a few words' : undefined),
    showCancelButton: true,
    confirmButtonText: confirmText,
    cancelButtonText: cancelText,
    confirmButtonColor: RED,
    cancelButtonColor: '#5f7170',
    focusCancel: false,
  });
  return result.isConfirmed ? result.value.trim() : null;
}

// Shows a link, picked out, for copying by hand (where the browser would not copy it itself)
export function showLink(title, link) {
  return Swal.fire({
    ...base, title, input: 'text', inputValue: link, inputAttributes: { readonly: 'readonly', 'aria-label': title },
    confirmButtonText: 'Done', confirmButtonColor: GREEN, didOpen: () => Swal.getInput().select(),
  });
}

// A short note in the corner that goes away by itself
const toast = Swal.mixin({
  toast: true,
  position: 'top-end',
  showConfirmButton: false,
  timer: 2600,
  timerProgressBar: true,
  customClass: { container: 'app-alert' },
  didOpen: (popup) => {
    popup.addEventListener('mouseenter', Swal.stopTimer);
    popup.addEventListener('mouseleave', Swal.resumeTimer);
  },
});

export const notifySuccess = (title, text) => toast.fire({ icon: 'success', title, text, ...(text ? { timer: 5000 } : {}) });
export const notifyError = (title) => toast.fire({ icon: 'error', title, timer: 4500 });
// Something to know, with a line of detail, left up long enough to read
export const notifyInfo = (title, text) => toast.fire({ icon: 'info', title, text, timer: 7000 });
