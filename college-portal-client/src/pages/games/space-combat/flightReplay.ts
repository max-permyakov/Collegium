// Runs of identical controls are written as "frames:control". Width changes
// and module choices occur between ticks, including while the game is paused.
export class FlightReplay {
  private commands: string[];
  private input = -1;
  private frames = 0;

  constructor(width: number) {
    this.commands = ['v3', 'w' + width];
  }

  tick(input: number) {
    if (input !== this.input) {
      this.flush();
      this.input = input;
    }
    this.frames++;
  }

  event(command: string) {
    this.flush();
    this.commands.push(command);
  }

  finish() {
    this.flush();
    return this.commands.join(',');
  }

  private flush() {
    if (this.frames) this.commands.push(this.frames + ':' + this.input);
    this.frames = 0;
  }
}
