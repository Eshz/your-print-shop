import type {collection} from './collection';
import type {ProductId} from './products';

type CatalogProductId = typeof collection[number]['id'];
// The center, width and height are percentages of the square product photograph.
export type PrintArea = [x: number, y: number, width: number, height: number, rotation?: number];
type Mockup = {areas: PrintArea[]; engraved?: boolean; curved?: boolean};

const mockups: Record<CatalogProductId, Mockup> = {
  'ceramic-mug': {curved: true, areas: [[44, 54, 44, 52]]},
  'enamel-mug': {curved: true, areas: [[44, 56, 47, 45]]},
  'tall-mug': {curved: true, areas: [[46, 56, 34, 54]]},
  'mug-pair': {curved: true, areas: [[33, 53, 27, 31], [68, 51, 27, 31]]},
  'travel-cup': {curved: true, areas: [[50, 52, 31, 36]]},
  'water-bottle': {curved: true, areas: [[49, 63, 27, 43]]},
  'tea-towel': {areas: [[47, 50, 45, 59, 7]]},
  'towel-pair': {areas: [[39, 49, 34, 39, 9], [73, 49, 15, 30, 7]]},
  apron: {areas: [[48, 41, 30, 31]]},
  coasters: {areas: [[49, 43, 59, 42, 8]]},
  placemats: {areas: [[46, 57, 65, 43, 7]]},
  'serving-board': {areas: [[48, 63, 57, 45, 9]], engraved: true},
  'adult-tee': {areas: [[48, 41, 39, 35]]},
  'youth-tee': {areas: [[46, 49, 39, 46, 4]]},
  crewneck: {areas: [[51, 49, 42, 41]]},
  hoodie: {areas: [[48, 44, 34, 34]]},
  cap: {areas: [[46, 43, 39, 24, 6]]},
  tote: {areas: [[46, 63, 48, 43]]},
  'book-bag': {areas: [[48, 63, 53, 48, 3]]},
  'zip-pouch': {areas: [[48, 55, 62, 45, 5]]},
  'pencil-case': {areas: [[56, 51, 69, 26, -7]]},
  'lunch-bag': {areas: [[43, 57, 47, 53, 4]]},
  'metal-keyring': {areas: [[45, 64, 37, 33]], engraved: true},
  'acrylic-keyring': {areas: [[46, 62, 41, 42, 7]]},
  pendant: {areas: [[47, 67, 29, 32]], engraved: true},
  bracelet: {areas: [[45, 58, 24, 26]], engraved: true},
  'wallet-card': {areas: [[50, 51, 66, 47, -5]], engraved: true},
  'bag-tag': {areas: [[47, 65, 52, 39, 7]]},
  'ceramic-ornament': {areas: [[49, 60, 45, 45]]},
  'wood-ornament': {areas: [[48, 65, 45, 42]], engraved: true},
  'framed-print': {areas: [[47, 50, 50, 58, 2]]},
  'art-print': {areas: [[49, 51, 55, 63, 3]]},
  canvas: {areas: [[51, 49, 60, 62, -3]]},
  'desk-block': {areas: [[48, 49, 53, 56, 3]]},
  journal: {areas: [[47, 49, 49, 65, 5]]},
  sketchbook: {areas: [[53, 49, 57, 60, -4]]},
  'note-cards': {areas: [[54, 52, 58, 46, -3]]},
  bookmark: {areas: [[44, 53, 17, 54, 26]], engraved: true},
  calendar: {areas: [[48, 36, 48, 29, 3]]},
  'mouse-pad': {areas: [[50, 49, 71, 42, -5]]},
};

export function productMockup(id: ProductId) {
  return Object.hasOwn(mockups, id) ? mockups[id as CatalogProductId] : undefined;
}
