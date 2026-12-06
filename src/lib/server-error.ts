const loggedErrors = new WeakSet<object>();

export function logServerError(operation: string, error: unknown) {
  if (typeof error === "object" && error !== null) {
    if (loggedErrors.has(error)) {
      return;
    }
    loggedErrors.add(error);
  }

  const errorType = error instanceof Error ? error.name : "UnknownError";
  const stack =
    error instanceof Error && error.stack
      ? error.stack
          .split("\n")
          .slice(1, 13)
          .map((frame) =>
            frame.replace(/(?:postgres(?:ql)?|https?):\/\/[^\s)]+/gi, "[redacted-url]"),
          )
      : [];

  console.error(
    JSON.stringify({
      event: "digisathi_server_error",
      operation,
      errorType,
      stack,
    }),
  );
}