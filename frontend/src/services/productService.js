import { get, post } from './http.js';

// params: { category, q, sort, featured }
export const listProducts = (params = {}) => get('/products?' + new URLSearchParams(params));
// The brands of a shop page's products ({ category, q }), those whose name has `search` in it:
// { brands: [{ name, count }], all }
export const listBrands = (params = {}) => get('/brands?' + new URLSearchParams(params));
export const getProduct = (slug) => get(`/products/${encodeURIComponent(slug)}`);
// A bulk enquiry about a product: { product (its slug), variant?, quantity, name, phone, email?, business?, city?, message? }
export const sendEnquiry = (enquiry) => post('/enquiries', enquiry);

// The approved reviews of a product: { summary: { rating, count, stars }, reviews }
export const getReviews = (slug) => get(`/products/${encodeURIComponent(slug)}/reviews`);
// The shop's latest reviews with their product, for the home page
export const getLatestReviews = () => get('/reviews');
