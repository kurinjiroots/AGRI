import { createSlice } from '@reduxjs/toolkit';
import * as adminService from '../services/adminService.js';
import { fetchStore } from './storeSlice.js';
import { addLoad, idle, thunk } from './helpers.js';

export const fetchAdminCategories = thunk('adminCategories/fetchList', () => adminService.listCategories());

// Makes a change, then refreshes the admin list and the storefront's category menu
const change = (type, run) => thunk(type, async (arg, { dispatch }) => {
  const result = await run(arg);
  dispatch(fetchAdminCategories());
  dispatch(fetchStore());
  return result;
});

// Pass parentId to add a subcategory
export const createCategory = change('adminCategories/create', ({ name, parentId }) => adminService.createCategory(name, parentId));
export const renameCategory = change('adminCategories/rename', ({ id, ...values }) => adminService.renameCategory(id, values));
// Categories are never deleted, only switched off (and on again)
export const setCategoryActive = change('adminCategories/setActive', ({ id, active }) => adminService.setCategoryActive(id, active));

const adminCategorySlice = createSlice({
  name: 'adminCategories',
  initialState: { list: idle() },
  reducers: {},
  extraReducers: (builder) => addLoad(builder, fetchAdminCategories, 'list'),
});

export default adminCategorySlice.reducer;
