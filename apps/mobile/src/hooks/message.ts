export const message = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong. Please retry.";
