// Keyboard, mouse and pointer lock. Look deltas and clicks are gathered here
// and taken once per frame, so the camera never trails behind the mouse.

const HELD_CODES = new Set(['Space', 'Tab', 'KeyG', 'ShiftLeft', 'ShiftRight', 'F5']);

export class Controls {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.lookX = 0;
    this.lookY = 0;
    this.mining = false;
    this.building = false;
    this.clickMine = false;
    this.clickBuild = false;
    this.locked = false;
    this.onLockChange = null;
    this.onWheel = null;

    window.addEventListener('keydown', (event) => {
      if (HELD_CODES.has(event.code)) event.preventDefault();
      this.keys.add(event.code);
    });
    window.addEventListener('keyup', (event) => this.keys.delete(event.code));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mining = false;
      this.building = false;
    });

    // Clicks work even if the browser refuses pointer lock, so a denied lock
    // costs the player mouse-look but never mining or building.
    canvas.addEventListener('mousedown', (event) => {
      event.preventDefault();
      if (event.button === 0) { this.mining = true; this.clickMine = true; }
      if (event.button === 2) { this.building = true; this.clickBuild = true; }
    });

    window.addEventListener('mouseup', (event) => {
      if (event.button === 0) this.mining = false;
      if (event.button === 2) this.building = false;
    });

    canvas.addEventListener('contextmenu', (event) => event.preventDefault());

    document.addEventListener('mousemove', (event) => {
      if (!this.locked) return;
      this.lookX += event.movementX || 0;
      this.lookY += event.movementY || 0;
    });

    canvas.addEventListener('wheel', (event) => {
      if (!this.locked) return;
      event.preventDefault();
      if (this.onWheel) this.onWheel(event.deltaY > 0 ? 1 : -1);
    }, { passive: false });

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.canvas;
      if (!this.locked) {
        this.mining = false;
        this.building = false;
      }
      if (this.onLockChange) this.onLockChange(this.locked);
    });

    canvas.addEventListener('click', () => {
      if (!this.locked) this.requestLock();
    });
  }

  down(code) {
    return this.keys.has(code);
  }

  requestLock() {
    if (this.locked) return;
    try {
      const attempt = this.canvas.requestPointerLock();
      if (attempt && attempt.catch) attempt.catch(() => {});
    } catch {
      // Pointer lock can be refused outside a user gesture; the game keeps playing.
    }
  }

  releaseLock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  takeLook() {
    const look = { x: this.lookX, y: this.lookY };
    this.lookX = 0;
    this.lookY = 0;
    return look;
  }

  takeClicks() {
    const clicks = { mine: this.clickMine, build: this.clickBuild };
    this.clickMine = false;
    this.clickBuild = false;
    return clicks;
  }

  clear() {
    this.keys.clear();
    this.mining = false;
    this.building = false;
    this.clickMine = false;
    this.clickBuild = false;
    this.lookX = 0;
    this.lookY = 0;
  }
}
