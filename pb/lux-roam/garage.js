// The three selector portraits use the actual car meshes and the same
// paint material as the road. No image files or second WebGL context.
import { CAR_DESIGN_IDS } from './car-designs.js';
import { onLanguage, t } from './i18n.js';
export function garage(renderer, day, model, select) {
  const camera = new THREE.PerspectiveCamera(20, 2.12, 0.1, 80);
  camera.position.set(4.4, 2.6, 6.1);
  camera.lookAt(0, 0.78, 0);
  const preview = new THREE.Scene(),
    parent = model.group.parent;
  const choices = document.getElementById('cars');
  const size = renderer.getSize(new THREE.Vector2()),
    ratio = renderer.getPixelRatio();
  const selected = model.designId;
  renderer.setPixelRatio(1);
  renderer.setSize(352, 166, false);
  renderer.setClearColor(0, 0);
  preview.add(model.group);
  day.update(camera, 0, 1);
  function choose(id) {
    for (const node of choices.children) node.setAttribute('aria-pressed', String(node.dataset.car === id));
    select(id);
  }
  for (const id of CAR_DESIGN_IDS) {
    const b = document.createElement('button'),
      c = document.createElement('canvas'),
      name = document.createElement('span');
    b.type = 'button';
    b.dataset.car = id;
    c.width = 352;
    c.height = 166;
    onLanguage(() => (name.textContent = t[id]));
    b.append(c, name);
    choices.appendChild(b);
    b.onclick = () => choose(id);
    model.setDesign(id, false);
    renderer.render(preview, camera);
    c.getContext('2d').drawImage(renderer.domElement, 0, 0);
  }
  parent.add(model.group);
  renderer.setPixelRatio(ratio);
  renderer.setSize(size.x, size.y, false);
  choose(selected);
}
