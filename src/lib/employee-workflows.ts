export function parseIndiaDateTimeLocal(value: string) {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;

  const [, datePart, hourPart, minutePart] = match;
  const date = new Date(`${datePart}T00:00:00.000Z`);
  const hour = Number(hourPart);
  const minute = Number(minutePart);
  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== datePart ||
    hour > 23 ||
    minute > 59
  ) {
    return null;
  }

  return new Date(`${value}:00+05:30`);
}
