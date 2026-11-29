import { getCurrentWindow } from "@tauri-apps/api/window";

class Fullscreen {
  on = $state(false);

  async set(value: boolean) {
    await getCurrentWindow().setFullscreen(value);
    this.on = value;
  }

  toggle() {
    return this.set(!this.on);
  }

  async sync() {
    this.on = await getCurrentWindow().isFullscreen();
  }
}

export const fullscreen = new Fullscreen();
