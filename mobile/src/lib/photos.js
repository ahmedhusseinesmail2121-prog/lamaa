// Real photographs bundled with the app (sources and licence: assets/photos/CREDITS.md).
export const PHOTOS = {
  burger: require('../../assets/photos/burger.jpg'),
  pizza: require('../../assets/photos/pizza.jpg'),
  shawarma: require('../../assets/photos/shawarma.jpg'),
  koshari: require('../../assets/photos/koshari.jpg'),
  grill: require('../../assets/photos/grill.jpg'),
  dessert: require('../../assets/photos/dessert.jpg'),
  feteer: require('../../assets/photos/feteer.jpg'),
  sushi: require('../../assets/photos/sushi.jpg'),
  chicken: require('../../assets/photos/chicken.jpg'),
  seafood: require('../../assets/photos/seafood.jpg'),
  breakfast: require('../../assets/photos/breakfast.jpg'),
  drinks: require('../../assets/photos/drinks.jpg'),
  coffee: require('../../assets/photos/coffee.jpg'),
  pasta: require('../../assets/photos/pasta.jpg'),
  salad: require('../../assets/photos/salad.jpg'),
  oriental: require('../../assets/photos/oriental.jpg'),
  spread: require('../../assets/photos/spread.jpg'),
  restaurant: require('../../assets/photos/restaurant.jpg'),
  courier: require('../../assets/photos/courier.jpg'),
  bag: require('../../assets/photos/bag.jpg'),
  wallet: require('../../assets/photos/wallet.jpg'),
  street: require('../../assets/photos/street.jpg'),
  phone: require('../../assets/photos/phone.jpg'),
};

// First match wins.
const KEYWORDS = [
  ['برجر', 'burger'], ['بيتزا', 'pizza'], ['شاورما', 'shawarma'], ['كشري', 'koshari'],
  ['مشوي', 'grill'], ['مشويات', 'grill'], ['كباب', 'grill'], ['كفتة', 'grill'],
  ['حلو', 'dessert'], ['كيك', 'dessert'], ['تورت', 'dessert'],
  ['فطير', 'feteer'], ['حواوشي', 'feteer'], ['سوشي', 'sushi'],
  ['فراخ', 'chicken'], ['دجاج', 'chicken'], ['سمك', 'seafood'], ['بحري', 'seafood'], ['جمبري', 'seafood'],
  ['فطار', 'breakfast'], ['بيض', 'breakfast'], ['عصير', 'drinks'], ['عصائر', 'drinks'], ['مشروب', 'drinks'],
  ['قهوة', 'coffee'], ['كافيه', 'coffee'], ['مكرونة', 'pasta'], ['باستا', 'pasta'], ['إيطالي', 'pasta'],
  ['سلط', 'salad'], ['صحي', 'salad'], ['مصري', 'oriental'], ['شرقي', 'oriental'], ['كبد', 'oriental'], ['فول', 'oriental'], ['طعمية', 'oriental'],
];

/** Photo that suits an Arabic dish, cuisine or restaurant name. */
export function photoFor(name, fallback = PHOTOS.spread) {
  const match = name && KEYWORDS.find(([word]) => name.includes(word));
  return match ? PHOTOS[match[1]] : fallback;
}
