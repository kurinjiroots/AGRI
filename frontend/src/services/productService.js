import { get } from './http.js';

// params: { category, q, sort, featured }
export const listProducts = (params = {}) => get('/products?' + new URLSearchParams(params));
export const getProduct = (slug) => get(`/products/${encodeURIComponent(slug)}`);

// The approved reviews of a product: { summary: { rating, count, stars }, reviews }
export const getReviews = (slug) => get(`/products/${encodeURIComponent(slug)}/reviews`);
// The shop's latest reviews with their product, for the home page
export const getLatestReviews = () => get('/reviews');
