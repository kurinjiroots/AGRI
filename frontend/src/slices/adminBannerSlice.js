// Home page banner carousel, as the admin manages it
import { createSlice } from '@reduxjs/toolkit';
import * as adminService from '../services/adminService.js';
import { fetchStore } from './storeSlice.js';
import { addLoad, idle, thunk } from './helpers.js';

export const fetchBanners = thunk('adminBanners/fetchList', () => adminService.listBanners());

// Makes a change, then refreshes the admin list and the storefront so it shows at once
const change = (type, run) => thunk(type, async (arg, { dispatch }) => {
  const result = await run(arg);
  await Promise.all([dispatch(fetchBanners()), dispatch(fetchStore())]);
  return result;
});

// `form` is a FormData. Without an id a new banner is created.
export const saveBanner = change('adminBanners/save', ({ id, form }) =>
  (id ? adminService.updateBanner(id, form) : adminService.createBanner(form)));
export const deleteBanner = change('adminBanners/delete', (id) => adminService.deleteBanner(id));
export const reorderBanners = change('adminBanners/reorder', (ids) => adminService.reorderBanners(ids));

const adminBannerSlice = createSlice({
  name: 'adminBanners',
  initialState: { list: idle() },
  reducers: {},
  extraReducers: (builder) => addLoad(builder, fetchBanners, 'list'),
});

export default adminBannerSlice.reducer;
