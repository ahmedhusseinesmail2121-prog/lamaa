import { ChefHat, Pill, ShoppingBasket, Utensils } from 'lucide-react-native';

/** Kinds of store on the platform (same as the website). Ordering is identical; only wording and listing differ. */
export const STORE_TYPES = {
  Restaurant: { value: 'Restaurant', label: 'مطاعم', one: 'مطعم', menu: 'المنيو', icon: Utensils, tone: 'tomato' },
  Pharmacy: { value: 'Pharmacy', label: 'صيدليات', one: 'صيدلية', menu: 'المنتجات', icon: Pill, tone: 'herb' },
  Grocery: { value: 'Grocery', label: 'سوبر ماركت', one: 'سوبر ماركت', menu: 'المنتجات', icon: ShoppingBasket, tone: 'herb' },
  HomeKitchen: { value: 'HomeKitchen', label: 'أكل بيتي', one: 'مطبخ بيتي', menu: 'المنيو', icon: ChefHat, tone: 'saffron' },
};

/** Types listed together on the home screen. Home kitchens have their own screen. */
export const MAIN_TYPES = ['Restaurant', 'Pharmacy', 'Grocery'];

export const typeInfo = (type) => STORE_TYPES[type] || STORE_TYPES.Restaurant;
