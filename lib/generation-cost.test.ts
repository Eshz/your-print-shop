import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {artworkCost, generationReservation} from './generation-cost';

test('charges text input, reference image input, and image output at uncached rates', () => {
  assert.equal(artworkCost({
    input_tokens: 1_100, input_tokens_details: {text_tokens: 100, image_tokens: 1_000},
    output_tokens: 3_000, total_tokens: 4_100,
  }), 98_500);
});

test('keeps the reservation when the provider omits complete usage', () => {
  assert.equal(artworkCost(), generationReservation);
  assert.equal(artworkCost({input_tokens: 2, output_tokens: 0, total_tokens: 2}), generationReservation);
  assert.equal(artworkCost({
    input_tokens: 2, input_tokens_details: {text_tokens: 1, image_tokens: 1},
    output_tokens: 2, total_tokens: 3,
  }), generationReservation);
});
