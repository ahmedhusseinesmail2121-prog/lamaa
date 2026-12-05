import { ChefHat, Pill, ShoppingBasket, Utensils } from 'lucide-react';

/** Kinds of store on the platform. They share ordering, delivery and settlement; only wording and listing differ. */
export const STORE_TYPES = {
  Restaurant: { value: 'Restaurant', label: 'مطاعم', one: 'مطعم', the: 'المطعم', menu: 'المنيو', nameLabel: 'اسم المطعم', categoryLabel: 'نوع الأكل', categoryHint: 'مشويات، بيتزا، حلويات…', icon: Utensils },
  Pharmacy: { value: 'Pharmacy', label: 'صيدليات', one: 'صيدلية', the: 'الصيدلية', menu: 'المنتجات', nameLabel: 'اسم الصيدلية', categoryLabel: 'القسم', categoryHint: 'أدوية، مستحضرات تجميل، أطفال…', icon: Pill },
  Grocery: { value: 'Grocery', label: 'سوبر ماركت', one: 'سوبر ماركت', the: 'السوبر ماركت', menu: 'المنتجات', nameLabel: 'اسم المحل', categoryLabel: 'القسم', categoryHint: 'بقالة، خضار وفاكهة، منظفات…', icon: ShoppingBasket },
  HomeKitchen: { value: 'HomeKitchen', label: 'أكل بيتي', one: 'مطبخ بيتي', the: 'المطبخ', menu: 'المنيو', nameLabel: 'اسم المطبخ', categoryLabel: 'نوع الأكل', categoryHint: 'محشي، معجنات، حلويات بيتي…', icon: ChefHat },
};

/** Types listed together on the main home page. Home kitchens have their own section. */
export const MAIN_TYPES = ['Restaurant', 'Pharmacy', 'Grocery'];

export const typeInfo = (type) => STORE_TYPES[type] || STORE_TYPES.Restaurant;
