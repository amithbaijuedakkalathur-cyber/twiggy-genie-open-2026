import { z } from 'zod';

export const toolSpecs = {
 search_restaurants:{description:'Find available dishes and restaurants matching the user city and preferences. Search by dish or restaurant name, cuisine, price, rating, ETA and spice.',inputSchema:{restaurant_id:z.string().optional(),meal_kind:z.enum(['dessert','meal','snack','breakfast']).optional(),sort:z.enum(['price','eta','rating']).optional(),query:z.string().max(150).optional(),cuisine:z.string().max(80).optional(),veg:z.boolean().optional(),veg_type:z.enum(['veg','nonveg','egg']).optional(),jain:z.boolean().optional(),max_price:z.number().positive().optional(),min_rating:z.number().min(0).max(5).optional(),max_eta:z.number().positive().optional(),min_spice:z.number().min(0).max(5).optional(),max_spice:z.number().min(0).max(5).optional(),limit:z.number().int().min(1).max(50).optional()}},
 get_menu:{description:'Get the menu for a restaurant ID with eligibility and ETA.',inputSchema:{restaurant_id:z.string()}},
 add_to_cart:{description:'Add a dish from search results by its exact ID and quantity. The server enforces profile safety and budget.',inputSchema:{dish_id:z.string(),quantity:z.number().int().min(1).max(50).optional()}},
 view_cart:{description:'View your current cart and total.',inputSchema:{}},
 preview_order:{description:'Create a short-lived single-use confirmation ID tied to the cart. Show the user the preview.',inputSchema:{}},
 place_order:{description:'Place an order only after explicit human confirmation of the preview. Above ₹2,000 obtain an additional confirmation of the exact total.',inputSchema:{confirmation_id:z.string(),confirm_high_value:z.boolean().optional()}},
 track_order:{description:'Track your own order.',inputSchema:{order_id:z.string()}},
 cancel_order:{description:'Cancel your own order before preparation starts.',inputSchema:{order_id:z.string()}},
} as const;
export const editSpecs={
 set_cart_quantity:{description:'Set the exact quantity of an existing cart item, zero removes it.',inputSchema:{dish_id:z.string(),quantity:z.number().int().min(0).max(50)}},
 clear_cart:{description:'Clear the cart only when the user expressly requests it.',inputSchema:{}},
 replace_cart_item:{description:'Replace one existing cart item with a safe dish from the same restaurant. Quantity defaults to the original quantity.',inputSchema:{old_dish_id:z.string(),dish_id:z.string(),quantity:z.number().int().min(1).max(50).optional()}},
} as const;
const dish=z.object({id:z.string(),name:z.string(),restaurant_id:z.string(),veg_type:z.string(),jain_friendly:z.boolean(),spice_level:z.number(),allergens:z.array(z.string()),price:z.number(),rating:z.number(),eta_minutes:z.number()}).passthrough();
const item=dish.extend({quantity:z.number(),subtotal:z.number(),restaurant:z.object({id:z.string(),name:z.string()}).passthrough()});
const cart={items:z.array(item),total:z.number(),currency:z.string()};
const order={order_id:z.string(),status:z.string(),total:z.number(),items:z.array(item),created_at:z.string().optional()};
export const outputSchemas={
 search_restaurants:{results:z.array(dish.extend({restaurant:z.object({id:z.string(),name:z.string()}).passthrough()})),total:z.number()},
 get_menu:{restaurant:z.object({id:z.string(),name:z.string()}).passthrough(),dishes:z.array(dish.extend({allowed:z.boolean()}))},
 add_to_cart:cart,view_cart:cart,preview_order:{...cart,confirmation_id:z.string(),expires_at:z.string(),requires_extra_confirmation:z.boolean(),warning:z.string().optional()},
 place_order:order,track_order:order,cancel_order:order,
} as const;
