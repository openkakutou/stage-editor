// Plays the stage's music so that the author hears what the file is: a play
// and a stop, one sound at a time, looping as the game does.

export interface PlayableSound {
  play(): Promise<void>;
  pause(): void;
  currentTime: number;
  loop: boolean;
}

export interface MusicPlayer {
  play(bytes: Uint8Array): void;
  stop(): void;
  playing(): boolean;
}

/** A sound made from the bytes of a music file (the browser decodes it). */
export function soundFromBytes(bytes: Uint8Array): PlayableSound {
  const blob = new Blob([bytes as Uint8Array<ArrayBuffer>]);
  return new Audio(URL.createObjectURL(blob));
}

export function createMusicPlayer(
  makeSound: (bytes: Uint8Array) => PlayableSound = soundFromBytes,
): MusicPlayer {
  let sound: PlayableSound | null = null;

  function stop(): void {
    if (sound === null) return;
    sound.pause();
    sound.currentTime = 0;
    sound = null;
  }

  return {
    play(bytes) {
      stop();
      const started = makeSound(bytes);
      started.loop = true;
      sound = started;
      started.play().catch(() => {
        if (sound === started) sound = null;
      });
    },
    stop,
    playing: () => sound !== null,
  };
}
