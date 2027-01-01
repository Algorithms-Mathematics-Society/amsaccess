import {
  holdsAt,
  lengthsFor,
  whenLabel,
  type WaiverLength,
} from "@/lib/client/cameraWaivers";

/** The choice that is really there: a contest that is over has no end to wait for. */
export function offeredLength(
  wanted: WaiverLength,
  endsAt: string | undefined,
  now: number,
): WaiverLength {
  return lengthsFor(endsAt, now).includes(wanted) ? wanted : "two-hours";
}

/** The sentence under the choice. */
export function lengthNote(
  length: WaiverLength,
  endsAt: string | undefined,
  now: number,
): string {
  const { until, tooShort } = holdsAt(length, endsAt, now);
  const stops = whenLabel(until, now);
  return tooShort
    ? `The contest ends later (${whenLabel(Date.parse(endsAt!), now)}). A waiver holds 12 hours at most, so this one stops at ${stops}. Whoever goes through setup after that needs a new one.`
    : `Valid until ${stops}.`;
}

export function WaiverLengthField({
  value,
  onChange,
  endsAt,
  now,
  className,
  disabled,
}: {
  value: WaiverLength;
  onChange: (next: WaiverLength) => void;
  endsAt?: string;
  now: number;
  className: string;
  disabled?: boolean;
}) {
  return (
    <select
      aria-label="How long"
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value as WaiverLength)}
      className={className}
    >
      {lengthsFor(endsAt, now).map((length) => (
        <option key={length} value={length}>
          {length === "contest-end" ? "Until the contest ends" : "2 hours"}
        </option>
      ))}
    </select>
  );
}
