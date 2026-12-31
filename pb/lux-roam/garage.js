// The three selector portraits use the actual car meshes and the same
// paint material as the road. No image files or second WebGL context.
import { CAR_DESIGN_IDS } from './car-designs.js';
import { onLanguage, t } from './i18n.js';
const WIDTH = 352,
  HEIGHT = 166;
/** `colour`: '' is the own colour of each car. */
export function garage(renderer, day, model, { colours, colour, select, repaint }) {
  const camera = new THREE.PerspectiveCamera(20, 2.12, 0.1, 80);
  camera.position.set(4.4, 2.6, 6.1);
  camera.lookAt(0, 0.78, 0);
  const preview = new THREE.Scene(),
    choices = document.getElementById('cars'),
    dots = document.getElementById('colours'),
    portraits = {};
  let chosen = model.designId;
  function dress(id) {
    model.setDesign(id, false);
    if (colour) model.setColour(colour);
  }
  function portray() {
    const parent = model.group.parent,
      place = model.group.position.clone(),
      turn = model.group.quaternion.clone(),
      size = renderer.getSize(new THREE.Vector2()),
      ratio = renderer.getPixelRatio();
    renderer.setPixelRatio(1);
    renderer.setSize(WIDTH, HEIGHT, false);
    renderer.setClearColor(0, 0);
    model.group.position.set(0, 0, 0);
    model.group.quaternion.identity();
    preview.add(model.group);
    day.update(camera, 0, 1);
    for (const id of CAR_DESIGN_IDS) {
      dress(id);
      renderer.render(preview, camera);
      const g = portraits[id].getContext('2d');
      g.clearRect(0, 0, WIDTH, HEIGHT);
      g.drawImage(renderer.domElement, 0, 0);
    }
    dress(chosen);
    parent.add(model.group);
    model.group.position.copy(place);
    model.group.quaternion.copy(turn);
    renderer.setPixelRatio(ratio);
    renderer.setSize(size.x, size.y, false);
  }
  const press = (box, key, value) => {
    for (const node of box.children) node.setAttribute('aria-pressed', String(node.dataset[key] === value));
  };
  function choose(id) {
    chosen = id;
    press(choices, 'car', id);
    dress(id);
    select(id);
  }
  function paint(id) {
    colour = id;
    press(dots, 'colour', id);
    portray();
    repaint(id);
  }
  for (const id of CAR_DESIGN_IDS) {
    const b = document.createElement('button'),
      c = (portraits[id] = document.createElement('canvas')),
      name = document.createElement('span');
    b.type = 'button';
    b.dataset.car = id;
    c.width = WIDTH;
    c.height = HEIGHT;
    onLanguage(() => (name.textContent = t[id]));
    b.append(c, name);
    choices.appendChild(b);
    b.onclick = () => choose(id);
  }
  for (const [id, shade] of Object.entries(colours)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.colour = id;
    b.style.setProperty('--paint', shade);
    onLanguage(() => b.setAttribute('aria-label', t.colours[id]));
    dots.append(b);
    // A second tap gives every car its own colour back.
    b.onclick = () => paint(id === colour ? '' : id);
  }
  portray();
  press(dots, 'colour', colour);
  choose(chosen);
}
