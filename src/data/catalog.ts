// SAMPLE DATA. These products are made up so we can build the shop before
// we have a real backend (the photos are free Unsplash photos, see
// assets/images/products/CREDITS.md). Later these products will come from a
// database; screens never import this file directly. They go through
// src/data/shop-api.ts, so only that file has to change.

import additionalCategories from './additional-categories.json';
import photoCollection from './photo-collection.json';
import burstCollection from './burst-collection.json';
import moreProducts from './more-products.json';
import { productPhotos, type Photo } from './product-photos';

export type { Photo } from './product-photos';

export type Category = {
  id: string;
  name: string;
  image?: Photo;
};

// A choice the shopper makes before adding to cart, e.g. Colour or Size
export type ProductOption = {
  name: string;
  values: string[];
};

export type Product = {
  id: string;
  title: string;
  categoryId: string;
  price: number; // what they pay, in whole Kenyan shillings
  originalPrice?: number; // the "was" price, shown crossed out when on sale
  rating: number; // 0 to 5
  reviewCount: number;
  sold: number;
  image?: Photo; // missing photos show a grey placeholder
  description: string;
  options?: ProductOption[];
  freeShipping: boolean;
  isFlashDeal?: boolean;
  stock: number; // below zero when units are owed on backorder
  allowBackorder?: boolean; // may be ordered beyond stock (set by supabase/10_allow_backorders.sql)
};

export const categories: Category[] = [
  ...additionalCategories.map(({ id, name, productId }) => ({ id, name, image: productPhotos[productId] })),
  { id: 'phones', name: 'Phones', image: productPhotos.p1 },
  { id: 'electronics', name: 'Electronics', image: productPhotos.e1 },
  { id: 'women', name: "Women's fashion", image: productPhotos.w1 },
  { id: 'men', name: "Men's fashion", image: productPhotos.m1 },
  { id: 'shoes', name: 'Shoes & bags', image: productPhotos.s2 },
  { id: 'home', name: 'Home & living', image: productPhotos.h1 },
  { id: 'kitchen', name: 'Kitchen', image: productPhotos.k1 },
  { id: 'beauty', name: 'Beauty', image: productPhotos.b2 },
  { id: 'toys', name: 'Toys & kids', image: productPhotos.t2 },
  { id: 'sports', name: 'Sports', image: productPhotos.sp1 },
];

const colours = { name: 'Colour', values: ['Black', 'White', 'Blue'] };
const clothingSizes = { name: 'Size', values: ['S', 'M', 'L', 'XL'] };
const shoeSizes = { name: 'Size', values: ['39', '40', '41', '42', '43', '44'] };

const productData: Omit<Product, 'image'>[] = [
  // Phones
  {
    id: 'p1', title: 'Budget 4G smartphone, 6.5" screen, 64 GB', categoryId: 'phones',
    price: 8499, originalPrice: 11999, rating: 4.4, reviewCount: 1287, sold: 5400,
    freeShipping: true, isFlashDeal: true, stock: 40,
    description: 'A big, bright screen, dual SIM and a battery that lasts all day. Good for WhatsApp, M-Pesa, YouTube and everyday photos.',
    options: [{ name: 'Colour', values: ['Black', 'Blue', 'Green'] }],
  },
  {
    id: 'p2', title: 'Fast charger 33W with USB-C cable', categoryId: 'phones',
    price: 899, originalPrice: 1500, rating: 4.6, reviewCount: 3410, sold: 12800,
    freeShipping: false, isFlashDeal: true, stock: 200,
    description: 'Charges most phones from empty to 50% in about 30 minutes. Includes a 1 m braided USB-C cable.',
  },
  {
    id: 'p3', title: 'Shockproof clear phone case', categoryId: 'phones',
    price: 350, rating: 4.3, reviewCount: 892, sold: 7600,
    freeShipping: false, stock: 500,
    description: 'Soft, see-through case with reinforced corners that protect against drops.',
  },
  {
    id: 'p4', title: '20,000 mAh power bank with LED display', categoryId: 'phones',
    price: 2199, originalPrice: 2999, rating: 4.5, reviewCount: 1540, sold: 4300,
    freeShipping: true, stock: 80,
    description: 'Charges a phone about four times. Two USB ports and one USB-C, with a screen showing how much charge is left.',
    options: [colours],
  },

  // Electronics
  {
    id: 'e1', title: 'Wireless earbuds with charging case', categoryId: 'electronics',
    price: 1899, originalPrice: 3499, rating: 4.5, reviewCount: 4210, sold: 21000,
    freeShipping: true, isFlashDeal: true, stock: 150,
    description: 'Bluetooth 5.3, touch controls and up to 24 hours of listening with the case.',
    options: [colours],
  },
  {
    id: 'e2', title: 'Smart watch, heart rate and step counter', categoryId: 'electronics',
    price: 2999, originalPrice: 4999, rating: 4.2, reviewCount: 987, sold: 6100,
    freeShipping: true, stock: 60,
    description: 'Shows calls and messages from your phone, tracks steps and sleep, and lasts about a week on a charge.',
    options: [{ name: 'Strap', values: ['Black', 'Pink', 'Grey'] }],
  },
  {
    id: 'e3', title: 'Portable Bluetooth speaker, waterproof', categoryId: 'electronics',
    price: 2499, rating: 4.6, reviewCount: 760, sold: 3200,
    freeShipping: true, stock: 45,
    description: 'Loud, clear sound with deep bass. Survives splashes and rain; 12 hours of play.',
    options: [{ name: 'Colour', values: ['Black', 'Red', 'Blue'] }],
  },
  {
    id: 'e4', title: 'LED desk lamp with USB charging port', categoryId: 'office',
    price: 1299, originalPrice: 1799, rating: 4.4, reviewCount: 412, sold: 2100,
    freeShipping: false, stock: 70,
    description: 'Three brightness levels and three colour temperatures. Flexible neck.',
  },

  // Women's fashion
  {
    id: 'w1', title: 'Floral summer maxi dress', categoryId: 'women',
    price: 1650, originalPrice: 2400, rating: 4.5, reviewCount: 634, sold: 2900,
    freeShipping: true, isFlashDeal: true, stock: 90,
    description: 'Light, flowing fabric with a tie waist. Perfect for warm days and weekend outings.',
    options: [{ name: 'Colour', values: ['Blue', 'Red', 'Yellow'] }, clothingSizes],
  },
  {
    id: 'w2', title: 'Ankara print wrap skirt', categoryId: 'women',
    price: 1200, rating: 4.7, reviewCount: 318, sold: 1400,
    freeShipping: false, stock: 55,
    description: 'Bold African print, adjustable wrap fit, falls just below the knee.',
    options: [clothingSizes],
  },
  {
    id: 'w3', title: 'Knit cardigan, long sleeve', categoryId: 'women',
    price: 1450, originalPrice: 1900, rating: 4.3, reviewCount: 221, sold: 980,
    freeShipping: false, stock: 40,
    description: 'Soft and warm for chilly mornings. Button front, two pockets.',
    options: [{ name: 'Colour', values: ['Mustard', 'Cream', 'Grey'] }, clothingSizes],
  },

  // Men's fashion
  {
    id: 'm1', title: 'Slim-fit cotton shirt', categoryId: 'men',
    price: 1150, originalPrice: 1600, rating: 4.4, reviewCount: 540, sold: 3100,
    freeShipping: false, stock: 120,
    description: 'Breathable cotton, easy to iron. Smart enough for work, relaxed enough for weekends.',
    options: [{ name: 'Colour', values: ['White', 'Light blue', 'Black'] }, clothingSizes],
  },
  {
    id: 'm2', title: 'Stretch denim jeans', categoryId: 'men',
    price: 1800, rating: 4.5, reviewCount: 780, sold: 4200,
    freeShipping: true, stock: 85,
    description: 'Classic five-pocket jeans with a little stretch for comfort.',
    options: [{ name: 'Waist', values: ['30', '32', '34', '36', '38'] }],
  },
  {
    id: 'm3', title: 'Pullover hoodie', categoryId: 'men',
    price: 1700, originalPrice: 2300, rating: 4.6, reviewCount: 412, sold: 2500,
    freeShipping: true, isFlashDeal: true, stock: 60,
    description: 'Thick fleece inside, kangaroo pocket and a drawstring hood.',
    options: [{ name: 'Colour', values: ['Black', 'Grey', 'Navy'] }, clothingSizes],
  },

  // Shoes & bags
  {
    id: 's1', title: 'Lightweight running sneakers', categoryId: 'sneakers',
    price: 2650, originalPrice: 3800, rating: 4.5, reviewCount: 1320, sold: 7800,
    freeShipping: true, isFlashDeal: true, stock: 110,
    description: 'Cushioned sole and breathable mesh. Great for jogging, the gym or all-day walking.',
    options: [{ name: 'Colour', values: ['White', 'Black', 'Grey'] }, shoeSizes],
  },
  {
    id: 's2', title: 'Leather ankle boots', categoryId: 'shoes',
    price: 3900, rating: 4.4, reviewCount: 287, sold: 900,
    freeShipping: true, stock: 30,
    description: 'Genuine leather with a sturdy rubber sole. Dresses up or down.',
    options: [shoeSizes],
  },
  {
    id: 's3', title: 'Laptop backpack, water resistant', categoryId: 'shoes',
    price: 1999, originalPrice: 2800, rating: 4.7, reviewCount: 960, sold: 5200,
    freeShipping: true, stock: 75,
    description: 'Padded sleeve fits laptops up to 15.6". Many pockets and a USB charging port on the side.',
    options: [{ name: 'Colour', values: ['Black', 'Grey'] }],
  },
  {
    id: 's4', title: 'Leather slide sandals', categoryId: 'shoes',
    price: 850, rating: 4.2, reviewCount: 345, sold: 2600,
    freeShipping: false, stock: 140,
    description: 'Comfortable everyday slides with a soft, cushioned footbed and a leather strap.',
    options: [shoeSizes],
  },

  // Home & living
  {
    id: 'h1', title: 'Soft fleece throw blanket', categoryId: 'home',
    price: 1350, originalPrice: 1900, rating: 4.8, reviewCount: 702, sold: 3900,
    freeShipping: true, stock: 65,
    description: 'Warm and cosy for the sofa or bed. 150 × 200 cm, machine washable.',
    options: [{ name: 'Colour', values: ['Grey', 'Beige', 'Green'] }],
  },
  {
    id: 'h2', title: 'Set of 4 indoor plant pots', categoryId: 'home',
    price: 990, rating: 4.5, reviewCount: 233, sold: 1100,
    freeShipping: false, stock: 50,
    description: 'Ceramic pots in four sizes with drainage holes and saucers.',
  },
  {
    id: 'h3', title: 'Solar LED garden lights, pack of 6', categoryId: 'home',
    price: 1499, originalPrice: 2200, rating: 4.3, reviewCount: 516, sold: 2800,
    freeShipping: true, isFlashDeal: true, stock: 95,
    description: 'Charge in the sun by day, switch on by themselves at night. No wiring needed.',
  },
  {
    id: 'h4', title: 'Mosquito net, ceiling hung', categoryId: 'home',
    price: 750, rating: 4.6, reviewCount: 1890, sold: 9700,
    freeShipping: false, stock: 300,
    description: 'Fine mesh fits beds up to 6 × 6 ft. Easy to hang from one hook.',
  },

  // Kitchen
  {
    id: 'k1', title: 'Non-stick frying pan, 28 cm', categoryId: 'kitchen',
    price: 1250, originalPrice: 1700, rating: 4.5, reviewCount: 840, sold: 4600,
    freeShipping: false, stock: 100,
    description: 'Cooks evenly and cleans easily. Works on gas and electric cookers.',
  },
  {
    id: 'k2', title: 'Electric kettle, 1.8 L', categoryId: 'kitchen',
    price: 1599, rating: 4.4, reviewCount: 1230, sold: 6300,
    freeShipping: true, stock: 70,
    description: 'Boils water fast and switches off on its own when done.',
  },
  {
    id: 'k3', title: 'Glass storage jars with lids, set of 5', categoryId: 'kitchen',
    price: 1850, originalPrice: 2500, rating: 4.7, reviewCount: 410, sold: 1700,
    freeShipping: true, isFlashDeal: true, stock: 45,
    description: 'Airtight screw lids keep flour, rice, beans and spices fresh. Easy to see what is inside.',
  },
  {
    id: 'k4', title: 'Stainless steel cooking set, 3 pots', categoryId: 'kitchen',
    price: 3499, originalPrice: 4800, rating: 4.6, reviewCount: 298, sold: 1200,
    freeShipping: true, stock: 25,
    description: 'Three sizes with glass lids. Strong handles that stay cool.',
  },

  // Beauty
  {
    id: 'b1', title: 'Shea butter body lotion, 400 ml', categoryId: 'beauty',
    price: 650, rating: 4.7, reviewCount: 1560, sold: 8800,
    freeShipping: false, stock: 220,
    description: 'Deeply moisturising, light scent, absorbs quickly.',
  },
  {
    id: 'b2', title: 'Matte lipstick set, 6 shades', categoryId: 'beauty',
    price: 899, originalPrice: 1400, rating: 4.3, reviewCount: 650, sold: 3500,
    freeShipping: false, isFlashDeal: true, stock: 130,
    description: 'Long-lasting colour from nude to bold red.',
  },
  {
    id: 'b3', title: 'Hair dryer with diffuser', categoryId: 'beauty',
    price: 2299, rating: 4.4, reviewCount: 388, sold: 1500,
    freeShipping: true, stock: 40,
    description: 'Two heat and two speed settings. The diffuser is great for natural hair.',
  },

  // Toys & kids
  {
    id: 't1', title: 'Wooden building blocks, 100 pieces', categoryId: 'toys',
    price: 1450, originalPrice: 1990, rating: 4.8, reviewCount: 520, sold: 2400,
    freeShipping: true, stock: 60,
    description: 'Colourful, smooth-sanded wooden blocks for stacking and building. Ages 3+.',
  },
  {
    id: 't2', title: 'Soft teddy bear, 40 cm', categoryId: 'toys',
    price: 950, rating: 4.9, reviewCount: 840, sold: 4100,
    freeShipping: false, stock: 90,
    description: 'Extra soft and cuddly. Makes a lovely gift.',
    options: [{ name: 'Colour', values: ['Brown', 'White', 'Pink'] }],
  },

  // Sports
  {
    id: 'sp1', title: 'Size 5 football', categoryId: 'sports',
    price: 1100, rating: 4.6, reviewCount: 670, sold: 3800,
    freeShipping: false, stock: 120,
    description: 'Match-quality stitched football for grass and turf.',
  },
  {
    id: 'sp2', title: 'Non-slip yoga mat, 6 mm', categoryId: 'sports',
    price: 1350, originalPrice: 1800, rating: 4.5, reviewCount: 455, sold: 2200,
    freeShipping: true, stock: 70,
    description: 'Cushioned and grippy, with a carry strap.',
    options: [{ name: 'Colour', values: ['Purple', 'Blue', 'Black'] }],
  },
  {
    id: 'sp3', title: 'Adjustable dumbbells, pair, 10 kg', categoryId: 'sports',
    price: 3200, originalPrice: 4200, rating: 4.4, reviewCount: 233, sold: 900,
    freeShipping: true, stock: 20,
    description: 'Add or remove plates to change the weight. Includes a storage case.',
  },
];

// New photography listings are samples, with no invented reviews or available stock.
const collectionProducts: Omit<Product, 'image'>[] = [...photoCollection, ...burstCollection].map(({ id, title, categoryId, price, description }) => ({
  id, title, categoryId, price, description,
  rating: 0, reviewCount: 0, sold: 0, stock: 0, freeShipping: false,
}));

// 100 more products (supabase/25_more_products.sql), with prices, stock and options
const extraProducts: Omit<Product, 'image'>[] = moreProducts.map(({ id, title, categoryId, price, originalPrice, stock, freeShipping, description, options }) => ({
  id, title, categoryId, price, description, stock, freeShipping, options,
  originalPrice: originalPrice ?? undefined,
  rating: 0, reviewCount: 0, sold: 0,
}));

// Ratings show real reviews only, and these samples have none, so every
// product says "No reviews yet" (the numbers above are just placeholders).
export const products: Product[] = [...productData, ...collectionProducts, ...extraProducts].map((product) => ({
  ...product,
  rating: 0,
  reviewCount: 0,
  image: productPhotos[product.id],
}));
