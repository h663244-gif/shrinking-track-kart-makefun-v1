// input-controls.js — keyboard and pointer input. Driving keys are held
// state (WASD/arrows, Shift drift, Space item); menu keys are edge events
// queued for the main loop (Enter start/next, arrows choose cup, P pause,
// R restart, M mute, H help). Clicking advances menus too. The playtest
// hook can inject held keys through the same state the keyboard writes.

export function createInputState() {
  return {
    held: new Set(),
    pressedQueue: [],
    pointerClicked: false,
  };
}

const DRIVING_CODES = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'ShiftLeft', 'ShiftRight', 'Space',
]);

export function attachInputListeners(input, canvas, onFirstGesture) {
  window.addEventListener('keydown', (event) => {
    onFirstGesture();
    if (DRIVING_CODES.has(event.code) || event.code === 'Enter') {
      event.preventDefault();
    }
    if (!event.repeat) {
      input.pressedQueue.push(event.code);
    }
    input.held.add(event.code);
  });
  window.addEventListener('keyup', (event) => {
    input.held.delete(event.code);
  });
  window.addEventListener('blur', () => input.held.clear());
  canvas.addEventListener('pointerdown', () => {
    onFirstGesture();
    input.pointerClicked = true;
    input.pressedQueue.push('PointerClick');
  });
}

// Translate held keys into kart controls for this frame. Space is an edge
// (one item use per press) handled by the caller draining pressedQueue.
export function readDrivingControls(input, itemPressed) {
  const held = input.held;
  const throttle = (held.has('KeyW') || held.has('ArrowUp')) ? 1 : 0;
  const brake = (held.has('KeyS') || held.has('ArrowDown')) ? 1 : 0;
  let steer = 0;
  if (held.has('KeyA') || held.has('ArrowLeft')) steer -= 1;
  if (held.has('KeyD') || held.has('ArrowRight')) steer += 1;
  return {
    throttle,
    brake,
    steer,
    drift: held.has('ShiftLeft') || held.has('ShiftRight'),
    useItem: itemPressed,
  };
}

export function drainPressedKeys(input) {
  const drained = input.pressedQueue.slice();
  input.pressedQueue.length = 0;
  input.pointerClicked = false;
  return drained;
}
