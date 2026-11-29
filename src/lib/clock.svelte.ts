// Shared wall clock (updates every few seconds).
class Clock {
  now = $state(new Date());
  constructor() {
    setInterval(() => (this.now = new Date()), 5_000);
  }
  get time() {
    return this.now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }
  get date() {
    return this.now.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" });
  }
  get shortDate() {
    return this.now.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
  }
}

export const clock = new Clock();
