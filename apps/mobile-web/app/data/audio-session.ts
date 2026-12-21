// The browser and operating system retain final control of the output route.
export function setAudioSession(type: "playback" | "play-and-record") {
  try {
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session) session.type = type;
  } catch { /* Unsupported or unavailable on this device. */ }
}
