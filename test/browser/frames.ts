/**
 * Waits a few frames. A scroll timeline, such as the one the scroll cue
 * follows, takes effect on the next frames after the Layer scrolls.
 */
export async function nextFrames(count = 3): Promise<void> {
  for (let frame = 0; frame < count; frame += 1) {
    await new Promise(requestAnimationFrame);
  }
}
