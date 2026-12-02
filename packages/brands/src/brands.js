/** Brand identities shared by routing, the studio and tracking. Legacy pages belong to Outskill. */
export const BRANDS = Object.freeze([
  Object.freeze({ id: 'outskill', label: 'Outskill', baseUrl: 'https://outskill.live', template: 'guide-page', eventName: 'Lead Form Submitted' }),
  Object.freeze({ id: 'staying-ahead', label: 'Staying Ahead', logo: 'https://stayingahead.ai/homepage/salogo.svg', baseUrl: 'https://stayingahead.live', template: 'staying-ahead-guide', eventName: 'Staying Ahead Lead Form Submitted' }),
]);
export const findBrand = (id = 'outskill') => BRANDS.find((brand) => brand.id === id);
