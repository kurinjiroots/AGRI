import { get, post } from './http.js';

// params: { category, q, sort, featured }
export const listProducts = (params = {}) => get('/products?' + new URLSearchParams(params));
export const getProduct = (slug) => get(`/products/${encodeURIComponent(slug)}`);

// Reviews of a product: { summary: { rating, count, stars }, reviews, mine, can_review, signed_in }
export const getReviews = (slug) => get(`/products/${encodeURIComponent(slug)}/reviews`);
// The signed-in buyer's review: { rating, title, body }
export const saveReview = (slug, review) => post(`/products/${encodeURIComponent(slug)}/reviews`, review);
// The shop's latest reviews with their product, for the home page
export const getLatestReviews = () => get('/reviews');
