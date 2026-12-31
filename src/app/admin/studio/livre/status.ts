/* Labels shared by the book import pages. */

export const STATUS_LABEL: Record<string, string> = { planning: "Reading the chapter…", planned: "Plan to check", building: "Writing…", done: "Written", failed: "Stopped" };
export const STATUS_TONE: Record<string, "blue" | "amber" | "green" | "red" | "grey"> = { planning: "blue", planned: "amber", building: "blue", done: "green", failed: "red" };
export const usd = (micros: number) => `$${(micros / 1_000_000).toFixed(2)}`;
