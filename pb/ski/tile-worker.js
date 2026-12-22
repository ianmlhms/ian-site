/* Decodes the streamed height tiles beside the page's thread (resort-data.js): 5-10 ms a tile on a slow tablet, some hundred of them
 * while the first metres are skied. */
import { decodeGrid } from './codec.js?v=9c87fd70f6';

self.postMessage({ ready: true });
self.onmessage = ({ data: { id, bytes } }) => {
  try {
    const grid = decodeGrid(bytes, 0, true);
    self.postMessage({ id, grid }, [(grid.u || grid.data).buffer]);
  } catch (error) { self.postMessage({ id, error: error.message }); }
};
