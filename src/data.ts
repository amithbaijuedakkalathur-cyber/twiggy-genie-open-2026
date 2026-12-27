import restaurants from '../dataset/restaurants.json';
import dishes from '../dataset/dishes.json';

export type Restaurant = typeof restaurants[number];
export type Dish = typeof dishes[number];
export const RESTAURANTS: Restaurant[] = restaurants;
export const DISHES: Dish[] = dishes;
export const restaurantById = new Map(RESTAURANTS.map(r => [r.id, r]));
export const dishById = new Map(DISHES.map(d => [d.id, d]));
export const CITY_COORDS: Record<string, [number, number]> = {
  Bengaluru: [12.9716, 77.5946], Mumbai: [19.076, 72.8777], Delhi: [28.6139, 77.209],
  Hyderabad: [17.385, 78.4867], Chennai: [13.0827, 80.2707], Pune: [18.5204, 73.8567],
};
export function distanceKm(a: [number, number], b: [number, number]) {
  const rad = Math.PI / 180, dLat = (b[0] - a[0]) * rad, dLng = (b[1] - a[1]) * rad;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}
