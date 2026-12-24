import { describe, expect, it, vi } from "vitest";
import { createMusicPlayer } from "./music-player.ts";

function fakeAudio() {
  const audio = {
    play: vi.fn(() => Promise.resolve()),
    pause: vi.fn(),
    currentTime: 5,
    loop: false,
    onended: null as null | (() => void),
  };
  return audio;
}

describe("createMusicPlayer", () => {
  it("plays the music and stops it from the start, one sound at a time", () => {
    const audio = fakeAudio();
    const created: Uint8Array[] = [];
    const player = createMusicPlayer((bytes) => {
      created.push(bytes);
      return audio;
    });
    const music = new Uint8Array([1, 2]);

    player.play(music);
    expect(audio.play).toHaveBeenCalledTimes(1);
    expect(audio.loop).toBe(true);
    expect(player.playing()).toBe(true);

    player.stop();
    expect(audio.pause).toHaveBeenCalled();
    expect(audio.currentTime).toBe(0);
    expect(player.playing()).toBe(false);

    player.play(music);
    player.play(music);
    expect(created.length).toBe(3);
    expect(audio.pause.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("says it is not playing when the browser refuses the sound", async () => {
    const audio = fakeAudio();
    audio.play = vi.fn(() => Promise.reject(new Error("no")));
    const player = createMusicPlayer(() => audio);

    player.play(new Uint8Array([1]));
    await Promise.resolve();
    await Promise.resolve();

    expect(player.playing()).toBe(false);
  });
});
