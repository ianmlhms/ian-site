// WebKit frees the numbers of a mesh only minutes after the last use, and a long
// drive climbs over 600 MB. Moved into an empty buffer they are gone at once.
export function release(numbers) {
  if (numbers?.byteLength > 1000) (numbers.buffer || numbers).transfer?.(0);
}
// For a mesh that owns its geometry, or an instanced one, which only owns its places.
export function discard(mesh) {
  if (mesh.isInstancedMesh) {
    mesh.dispose();
    release(mesh.instanceMatrix.array);
    release(mesh.instanceColor?.array);
    return;
  }
  const { attributes, index } = mesh.geometry;
  mesh.geometry.dispose();
  for (const { array } of Object.values(attributes)) release(array);
  release(index?.array);
}
