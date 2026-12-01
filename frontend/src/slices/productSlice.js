// Catalogue as shoppers see it
import { createSlice } from '@reduxjs/toolkit';
import * as productService from '../services/productService.js';
import { addLoad, idle, thunk } from './helpers.js';

// params: { category, q, sort }
export const fetchProducts = thunk('products/fetchList', (params) => productService.listProducts(params));
export const fetchFeatured = thunk('products/fetchFeatured', () => productService.listProducts({ featured: 1 }));
export const fetchLatest = thunk('products/fetchLatest', () => productService.listProducts({ sort: 'newest' }));
export const fetchProduct = thunk('products/fetchOne', (slug) => productService.getProduct(slug));

const productSlice = createSlice({
  name: 'products',
  initialState: { list: idle(), featured: idle(), latest: idle(), detail: idle() },
  reducers: {},
  extraReducers: (builder) => {
    addLoad(builder, fetchProducts, 'list');
    addLoad(builder, fetchFeatured, 'featured');
    addLoad(builder, fetchLatest, 'latest');
    addLoad(builder, fetchProduct, 'detail');
  },
});

export default productSlice.reducer;
