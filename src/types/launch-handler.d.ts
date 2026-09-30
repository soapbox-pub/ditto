/**
 * Type declarations for the Launch Handler API's `window.launchQueue`. This
 * is a Chromium-only API not included in TypeScript's default DOM lib.
 *
 * @see https://developer.mozilla.org/en-US/docs/Web/API/Launch_Handler_API
 */

interface LaunchParams {
  readonly targetURL?: string;
  readonly files: readonly FileSystemHandle[];
}

interface LaunchQueue {
  setConsumer(consumer: (params: LaunchParams) => void): void;
}

interface Window {
  readonly launchQueue?: LaunchQueue;
}
