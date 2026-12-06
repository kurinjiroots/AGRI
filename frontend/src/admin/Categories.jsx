import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import AddIcon from '@mui/icons-material/Add';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import SubdirectoryArrowRightIcon from '@mui/icons-material/SubdirectoryArrowRight';
import { useLoad } from '../hooks.js';
import { createCategory, fetchAdminCategories, renameCategory, setCategoryActive } from '../slices/adminCategorySlice.js';
import { categoryTree, flatCategories } from '../utils/format.js';
import { ErrorAlert, Loading, PageHeader, Panel, TablePanel } from '../components/ui.jsx';
import { confirmAction, notifySuccess } from '../utils/alerts.js';
import { AdminEmpty, NoMatches, Pager, TableToolbar, useServerTable } from './tableTools.jsx';
import { CATEGORY_COLUMNS } from './exportColumns.js';
import * as adminService from '../services/adminService.js';
import GoogleFields from '../components/GoogleFields.jsx';

// What a category is called at each depth, and what can be added inside it
const LEVELS = [
  { name: 'Category', add: 'Group', chip: { color: 'primary', variant: 'filled' } },
  { name: 'Group', add: 'Sub-category', chip: { color: 'primary', variant: 'outlined' } },
  { name: 'Sub-category', add: null, chip: { variant: 'outlined' } },
];

export default function Categories() {
  const dispatch = useDispatch();
  const { data: categories, error } = useLoad(fetchAdminCategories, (state) => state.adminCategories.list);
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState('');
  // The category being edited: { id, name, path, seo_title, seo_description }
  const [editing, setEditing] = useState(null);
  const shopName = useSelector((state) => state.store.settings.store_name) || '';
  const [actionError, setActionError] = useState(null);

  const rows = categories ? flatCategories(categoryTree(categories)) : [];
  // The table: the server searches the categories and sends one page of them at a time, each
  // with its depth, its path and the products in it and everything inside it
  const table = useServerTable(adminService.listCategories, { pageSize: 25 });
  // A new one can go inside a category or a group, but not inside a sub-category
  const parents = rows.filter((c) => c.depth < 2);
  const parent = parents.find((c) => String(c.id) === parentId);
  const adding = parent ? LEVELS[parent.depth].add : 'Category';

  // Runs a change; the slice then refreshes this list and the storefront's category menu
  async function run(action) {
    setActionError(null);
    try {
      await dispatch(action).unwrap();
      table.reload();
      return true;
    } catch (err) {
      setActionError(err.message);
      return false;
    }
  }

  async function add(event) {
    event.preventDefault();
    if (await run(createCategory({ name, parentId: parentId ? Number(parentId) : null }))) setName('');
  }

  // Its name, and its own title and description in Google (empty: made from its name and products)
  const edit = (c) => { setActionError(null); setEditing({ id: c.id, name: c.name, path: c.path, seo_title: c.seo_title || '', seo_description: c.seo_description || '' }); };
  const change = (event) => setEditing({ ...editing, [event.target.name]: event.target.value });
  async function save(event) {
    event.preventDefault();
    const { id, name: newName, seo_title: seoTitle, seo_description: seoDescription } = editing;
    if (await run(renameCategory({ id, name: newName, seo_title: seoTitle, seo_description: seoDescription }))) {
      setEditing(null);
      notifySuccess(`"${newName.trim()}" is saved`);
    }
  }

// Categories are never deleted. Switched off, a category, everything inside it and the products
  // filed in them leave the shop until it is switched on again.
  async function switchOn(category, on) {
    if (!on) {
      const { inside, total_products: products } = category;
      const parts = [];
      if (inside) parts.push(`the ${inside} categor${inside === 1 ? 'y' : 'ies'} inside it`);
      if (products) parts.push(`${products} product${products === 1 ? '' : 's'}`);
      const text = `Shoppers will no longer see it${parts.length ? `, ${parts.join(' or its ')}` : ''}. Nothing is deleted: switch it on again to bring it all back.`;
      if (!(await confirmAction({ title: `Switch off "${category.name}"?`, text, confirmText: 'Switch off' }))) return;
    }
    if (await run(setCategoryActive({ id: category.id, active: on }))) notifySuccess(on ? `"${category.name}" is back in the shop` : `"${category.name}" is switched off`);
  }

  // Choose where the next one goes, and bring the form into view
  function addInside(category) {
    setParentId(String(category.id));
    document.querySelector('[data-category-form] input[name=name]')?.focus();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <>
      <PageHeader title="Categories" subtitle="Three levels: a category, the groups inside it, and the sub-categories inside a group. These build the store's menu. Categories are never deleted: switch one off to take it and its products out of the shop." />
      {(error || table.error || actionError) && <ErrorAlert>{error?.message || table.error?.message || actionError}</ErrorAlert>}

      <Panel component="form" onSubmit={add} sx={{ mb: 2.5 }} data-category-form>
        <Typography variant="h3" sx={{ mb: 0.5 }}>Add a {adding.toLowerCase()}</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {parent ? `It will go inside ${parent.path}.` : 'A main category shows in the menu bar of the store.'}
        </Typography>
        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr auto' }, alignItems: 'start' }}>
          <TextField name="name" label={`${adding} name`} required value={name} onChange={(e) => setName(e.target.value)} />
          <TextField name="parent_id" select label="Goes inside" value={parentId} onChange={(e) => setParentId(e.target.value)}>
            <MenuItem value="">Nothing: a main category</MenuItem>
            {parents.map((c) => <MenuItem key={c.id} value={String(c.id)} sx={{ pl: 2 + c.depth * 2.5, fontWeight: c.depth === 0 ? 600 : 400 }}>{c.path}</MenuItem>)}
          </TextField>
          <Button type="submit" variant="contained" startIcon={<AddIcon />} sx={{ height: 40, whiteSpace: 'nowrap' }}>Add {adding.toLowerCase()}</Button>
        </Box>
      </Panel>

      {!categories && !error && <Loading />}
      {categories && categories.length === 0 && <AdminEmpty title="No categories yet" text="Add a main category above. It becomes an entry in the store's menu bar." />}
      {rows.length > 0 && table.rows && (
        <TablePanel>
          <TableToolbar {...table.search} placeholder="Search categories…" download={async () => ({ title: 'Categories', columns: CATEGORY_COLUMNS, rows: await table.everyRow() })} />
          {table.total === 0 && <NoMatches onClear={() => table.setQuery('')} />}
          <Table sx={{ display: table.total === 0 ? 'none' : 'table' }}>
            <TableHead>
              <TableRow><TableCell>Name</TableCell><TableCell>Level</TableCell><TableCell align="right">Products</TableCell><TableCell>In the shop</TableCell><TableCell /></TableRow>
            </TableHead>
            <TableBody>
              {table.rows.map((c) => {
                const level = LEVELS[c.depth];
                // Products filed here and in everything inside it
                const total = c.total_products;
                const on = c.active !== 0 && c.active !== false;
                return (
                  <TableRow key={c.id} hover data-category-row={c.name} data-depth={c.depth} data-active={on ? 1 : 0} sx={{ opacity: on && !c.off_above ? 1 : 0.72 }}>
                    <TableCell sx={{ pl: 2 + c.depth * 3.5 }}>
                      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', fontWeight: c.depth === 0 ? 700 : c.depth === 1 ? 600 : 400 }}>
                        {c.depth > 0 && <SubdirectoryArrowRightIcon fontSize="small" color="disabled" />}
                        <span>{c.name}</span>
                        {(c.seo_title || c.seo_description) && <Tooltip title="Has its own title or description in Google"><Chip size="small" variant="outlined" label="Google text" data-google-text /></Tooltip>}
                      </Stack>
                    </TableCell>
                    <TableCell><Chip size="small" label={level.name} {...level.chip} /></TableCell>
                    <TableCell align="right">
                      {total}
                      {total !== c.product_count && <Typography variant="body2" color="text.secondary">{c.product_count} directly</Typography>}
                    </TableCell>
                    <TableCell>
                      <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
                        <Tooltip title={on ? 'Switched on. Click to take it out of the shop' : 'Switched off. Click to put it back in the shop'}>
                          <Switch checked={on} onChange={(event) => switchOn(c, event.target.checked)} slotProps={{ input: { 'aria-label': `${c.name}: in the shop` } }} data-category-switch />
                        </Tooltip>
                        {!on && <Chip size="small" label="Switched off" />}
                        {on && c.off_above && <Typography variant="body2" color="text.secondary" data-off-above>Hidden: "{c.off_above}" is off</Typography>}
                      </Stack>
                    </TableCell>
                    <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                      {level.add && <Button size="small" startIcon={<AddIcon />} onClick={() => addInside(c)}>{level.add}</Button>}
                      <Tooltip title="Edit name and Google text"><IconButton aria-label={`Edit ${c.name}`} onClick={() => edit(c)}><EditOutlinedIcon /></IconButton></Tooltip>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          <Pager {...table.pager} />
        </TablePanel>
      )}

      <Dialog open={!!editing} onClose={() => setEditing(null)} fullWidth maxWidth="sm" data-category-dialog>
        {editing && (
          <Box component="form" onSubmit={save} noValidate>
            <DialogTitle>Edit {editing.path || editing.name}</DialogTitle>
            <DialogContent>
              {actionError && <ErrorAlert>{actionError}</ErrorAlert>}
              <Stack spacing={2.5} sx={{ pt: 1 }}>
                <TextField name="name" label="Name" required autoFocus value={editing.name} onChange={change}
                  helperText="Renaming keeps the page's web address, so links and Google keep working" />
                <Box>
                  <Typography sx={{ fontWeight: 600 }}>In Google</Typography>
                  <Typography variant="body2" color="text.secondary">How this category's page shows in Google search. Left empty, the grey text is used.</Typography>
                </Box>
                <GoogleFields title={editing.seo_title} description={editing.seo_description} onChange={change}
                  autoTitle={`${editing.name.trim()} – ${shopName}`} autoDescription={`Buy ${editing.name.trim()} online from ${shopName}: then the names of its first products.`} />
              </Stack>
            </DialogContent>
            <DialogActions sx={{ px: 3, pb: 2.5 }}>
              <Button onClick={() => setEditing(null)}>Cancel</Button>
              <Button type="submit" variant="contained" data-category-save>Save</Button>
            </DialogActions>
          </Box>
        )}
      </Dialog>
    </>
  );
}
