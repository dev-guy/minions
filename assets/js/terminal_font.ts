// The only terminal font the app serves; the others are installed or not.
const webFont = "MesloLGS NF";
const styles = ["normal", "bold", "italic", "bold italic"];

// Whether a terminal can use the font family: false when the web font fails to
// load, in any style, or takes too long.
export async function loadTerminalFont(
  family: string,
  fonts: Pick<FontFaceSet, "load"> = document.fonts,
  timeoutMs = 5000,
): Promise<boolean> {
  if (family !== webFont) return true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.all(
        styles.map((style) => fonts.load(`${style} 13px "${webFont}"`)),
      ).then((loaded) => loaded.every((faces) => faces.length > 0)),
      new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(false), timeoutMs);
      }),
    ]);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
