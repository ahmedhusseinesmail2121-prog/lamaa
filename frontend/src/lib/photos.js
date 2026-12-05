// Verified Unsplash photos (free to use under the Unsplash license). Swap for your own brand photography anytime.
export const photo = (id, w = 800) => `https://images.unsplash.com/photo-${id}?w=${w}&q=75&auto=format&fit=crop`;

export const PHOTOS = {
  hero: '1526016650454-68a6f488910a',
  heroSide: '1568901346375-23c9450c58cd',
  auth: '1565299624946-b28f40a0ae38',
  rider: '1617347454431-f49d7ff5c3b1',
  partner: '1771285119318-b342c3ecc51c',
};

const CUISINES = {
  'برجر': '1568901346375-23c9450c58cd',
  'بيتزا': '1513104890138-7c749659a591',
  'مشويات': '1555939594-58d7cb561ad1',
  'سوري': '1529006557810-274b9b2fc783',
  'شرقي': '1786174045055-1eb50942e273',
  'مصري': '1775181180462-18b20da9340e',
  'آسيوي': '1579584425555-c3ce17fd4351',
  'حلويات': '1606313564200-e75d5e30476c',
  'قهوة': '1511920170033-f8396924c348',
  'فراخ': '1777891258069-454e66f8bedc',
};
export const cuisinePhoto = (name, w = 200) => (CUISINES[name] ? photo(CUISINES[name], w) : null);
