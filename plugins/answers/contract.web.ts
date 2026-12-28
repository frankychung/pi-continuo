// What other plugins may do with a digest on the page.

/**
 * Unfolds the details of `answer`, as a press on "full answer" does. One that is still to fold, as the person was
 * scrolled up when it finished, then starts open. Nothing for an answer without a digest.
 */
export function unfold({ answer }: { answer: HTMLElement }): void {
	answer.dataset.continuoUnfolded = "";
	answer.querySelector<HTMLButtonElement>('[data-continuo-head] > button[aria-expanded="false"]')?.click();
}
