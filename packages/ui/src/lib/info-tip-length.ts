// Shared by server and client code (info-tip.tsx is client only).

/**
 * Descriptions longer than this go behind a "?" (about two lines on a phone).
 * Shorter ones, like "2 saved" or "Not booked yet", stay under the title.
 */
export const INFO_TIP_LENGTH = 80;

/** True when a description is long enough to sit behind a "?". */
export const isLongDescription = (text: string | undefined | null): text is string => !!text && text.length > INFO_TIP_LENGTH;
