export function makeImageSrcAbsolute(image: HTMLImageElement): void {
  // Svelte keeps the SSR src during hydration, but layout images survive route changes.
  if (image.getAttribute('src')?.startsWith('.')) {
    image.setAttribute('src', image.src);
  }
}
