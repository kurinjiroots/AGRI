import { get } from './http.js';

// params: { category, q, sort, featured }
export const listProducts = (params = {}) => get('/products?' + new URLSearchParams(params));
export const getProduct = (slug) => get(`/products/${encodeURIComponent(slug)}`);
